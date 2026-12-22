/* The day's clock, for tests/e2e/page_day.py only: every program of a test world (the daemons, the hooks, the agents'
   stand-ins) is started with this preloaded, and reads the wall clock moved by the number of milliseconds held in
   the 8-byte file named by HUDDLE_DAY_CLOCK. The script moves that number from a morning (or a day last week) up to
   zero, so that what Huddle keeps of a working day is kept by Huddle itself, at the times of that day, and the world
   runs on the real clock once the page opens. Only the wall clock moves; the monotonic clock is untouched. */
#define _GNU_SOURCE
#include <dlfcn.h>
#include <fcntl.h>
#include <stdint.h>
#include <stdlib.h>
#include <sys/mman.h>
#include <sys/time.h>
#include <time.h>
#include <unistd.h>

static volatile const int64_t *shift;
static int (*real_clock)(clockid_t, struct timespec *);

__attribute__((constructor)) static void day_clock_init(void) {
  real_clock = (int (*)(clockid_t, struct timespec *))dlsym(RTLD_NEXT, "clock_gettime");
  const char *f = getenv("HUDDLE_DAY_CLOCK");
  if (!f) return;
  int fd = open(f, O_RDONLY);
  if (fd < 0) return;
  void *p = mmap(0, 8, PROT_READ, MAP_SHARED, fd, 0);
  close(fd);
  if (p != MAP_FAILED) shift = (volatile const int64_t *)p;
}

static void moved(struct timespec *t) {
  if (!shift) return;
  int64_t ns = (int64_t)t->tv_sec * 1000000000LL + t->tv_nsec + *shift * 1000000LL;
  t->tv_sec = ns / 1000000000LL;
  t->tv_nsec = ns % 1000000000LL;
}

int clock_gettime(clockid_t c, struct timespec *t) {
  if (!real_clock) day_clock_init();
  int r = real_clock(c, t);
  if (r == 0 && (c == CLOCK_REALTIME || c == CLOCK_REALTIME_COARSE)) moved(t);
  return r;
}

int gettimeofday(struct timeval *tv, void *tz) {
  struct timespec t;
  (void)tz;
  if (clock_gettime(CLOCK_REALTIME, &t)) return -1;
  if (tv) { tv->tv_sec = t.tv_sec; tv->tv_usec = t.tv_nsec / 1000; }
  return 0;
}

time_t time(time_t *out) {
  struct timespec t;
  clock_gettime(CLOCK_REALTIME, &t);
  if (out) *out = t.tv_sec;
  return t.tv_sec;
}
