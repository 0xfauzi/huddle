/* A slow or lossy link, for tests: every UDP datagram a program sends (sendmsg) waits its turn on a line of a given
   rate, delay and loss before it is sent. Preloaded; the numbers are five int32 in the file named by HUDDLE_SLOW_LINK,
   read at every datagram, so a script changes them while it runs: bytes a second (0: no limit), delay ms, jitter ms,
   loss in 1000, and how many ms of data the line holds before it drops. */
#define _GNU_SOURCE
#include <dlfcn.h>
#include <errno.h>
#include <fcntl.h>
#include <netinet/in.h>
#include <pthread.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/socket.h>
#include <time.h>
#include <unistd.h>
#ifndef UDP_SEGMENT
#define UDP_SEGMENT 103
#endif

struct item { struct item *next; int64_t due; int fd; socklen_t tolen; struct sockaddr_storage to; size_t clen, len; char ctl[256]; char data[]; };
static volatile const int32_t *line;
static ssize_t (*real_send)(int, const struct msghdr *, int);
static int (*real_opt)(int, int, int, const void *, socklen_t);
static pthread_mutex_t mu = PTHREAD_MUTEX_INITIALIZER;
static pthread_cond_t cv;
static struct item *head, *tail;
static int64_t busy_until, last_due;

static int64_t now_us(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return (int64_t)t.tv_sec * 1000000 + t.tv_nsec / 1000; }

static void *run(void *a) {
  (void)a;
  pthread_mutex_lock(&mu);
  for (;;) {
    if (!head) { pthread_cond_wait(&cv, &mu); continue; }
    int64_t w = head->due - now_us();
    if (w > 0) { struct timespec t = {(head->due) / 1000000, (head->due % 1000000) * 1000}; pthread_cond_timedwait(&cv, &mu, &t); continue; }
    struct item *i = head; head = i->next; if (!head) tail = 0;
    pthread_mutex_unlock(&mu);
    struct iovec v = {i->data, i->len};
    struct msghdr m = {.msg_name = i->tolen ? &i->to : 0, .msg_namelen = i->tolen, .msg_iov = &v, .msg_iovlen = 1, .msg_control = i->clen ? i->ctl : 0, .msg_controllen = i->clen};
    real_send(i->fd, &m, MSG_DONTWAIT);
    free(i);
    pthread_mutex_lock(&mu);
  }
  return 0;
}

static void start(void) {
  pthread_condattr_t c; pthread_condattr_init(&c); pthread_condattr_setclock(&c, CLOCK_MONOTONIC); pthread_cond_init(&cv, &c);
  pthread_t t; pthread_create(&t, 0, run, 0); pthread_detach(t);
}

__attribute__((constructor)) static void init(void) {
  real_send = dlsym(RTLD_NEXT, "sendmsg"); real_opt = dlsym(RTLD_NEXT, "setsockopt");
  const char *f = getenv("HUDDLE_SLOW_LINK"); int fd = f ? open(f, O_RDONLY) : -1;
  if (fd < 0) return;
  void *p = mmap(0, 20, PROT_READ, MAP_SHARED, fd, 0); close(fd);
  if (p != MAP_FAILED) line = p;
}

/* no segment offload: one sendmsg is one datagram */
int setsockopt(int fd, int l, int o, const void *v, socklen_t n) {
  if (line && l == IPPROTO_UDP && o == UDP_SEGMENT) { errno = ENOPROTOOPT; return -1; }
  return real_opt(fd, l, o, v, n);
}

ssize_t sendmsg(int fd, const struct msghdr *m, int flags) {
  int type = 0; socklen_t tl = sizeof type; size_t len = 0;
  if (!line || !m->msg_namelen || getsockopt(fd, SOL_SOCKET, SO_TYPE, &type, &tl) || type != SOCK_DGRAM ||
      ((struct sockaddr *)m->msg_name)->sa_family == AF_UNIX || m->msg_controllen > 256) return real_send(fd, m, flags);
  static pthread_once_t once = PTHREAD_ONCE_INIT; pthread_once(&once, start);
  for (size_t i = 0; i < m->msg_iovlen; i++) len += m->msg_iov[i].iov_len;
  int32_t rate = line[0], delay = line[1], jit = line[2], loss = line[3], hold = line[4];
  pthread_mutex_lock(&mu);
  int64_t t = now_us(), at = t;
  if (rate) {
    if (busy_until < t) busy_until = t;
    if (busy_until - t > (int64_t)hold * 1000) { pthread_mutex_unlock(&mu); return len; }
    busy_until += (int64_t)(len + 28) * 1000000 / rate; at = busy_until;
  }
  if (loss && rand() % 1000 < loss) { pthread_mutex_unlock(&mu); return len; }
  at += (int64_t)delay * 1000 + (jit ? rand() % (jit * 1000) : 0);
  if (at < last_due) at = last_due;
  last_due = at;
  struct item *i = malloc(sizeof *i + len);
  i->next = 0; i->due = at; i->fd = fd; i->len = len; i->tolen = m->msg_namelen; memcpy(&i->to, m->msg_name, m->msg_namelen);
  i->clen = m->msg_controllen; if (i->clen) memcpy(i->ctl, m->msg_control, i->clen);
  size_t o = 0; for (size_t k = 0; k < m->msg_iovlen; k++) { memcpy(i->data + o, m->msg_iov[k].iov_base, m->msg_iov[k].iov_len); o += m->msg_iov[k].iov_len; }
  if (tail) tail->next = i; else head = i;
  tail = i; pthread_cond_signal(&cv); pthread_mutex_unlock(&mu);
  return len;
}
