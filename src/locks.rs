//! `std::sync::Mutex`, and in debug builds a check of the order its locks are taken in.
//!
//! Two threads that take the same two locks in opposite orders stop for good when they do it at the same moment, and
//! Huddle on that computer then answers nobody until it is killed. The moment is rare, so a test that runs both paths
//! mostly passes. A debug build therefore keeps every order it has seen ("held A, then took B") and reports the first
//! one that closes a circle, also when nothing stopped: on stderr, in `target/lock-order.log` of the sources it was
//! built from, and as a panic in unit tests. A release build uses the standard library's lock as it is.

#[cfg(not(debug_assertions))]
pub use std::sync::Mutex;

#[cfg(debug_assertions)]
pub use checked::Mutex;

#[cfg(debug_assertions)]
mod checked {
    use std::cell::RefCell;
    use std::collections::HashMap;
    use std::ops::{Deref, DerefMut};
    use std::panic::Location;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::{LockResult, PoisonError, TryLockError, TryLockResult};

    type Place = &'static Location<'static>;
    /// (held, then taken) and where each was, the first time.
    type Orders = HashMap<(usize, usize), (Place, Place)>;

    static NEXT: AtomicUsize = AtomicUsize::new(1);
    static ORDERS: std::sync::Mutex<Option<Orders>> = std::sync::Mutex::new(None);

    thread_local! {
        static HELD: RefCell<Vec<(usize, Place)>> = const { RefCell::new(Vec::new()) };
    }

    pub struct Mutex<T: ?Sized> {
        /// 0 until it is first locked.
        id: AtomicUsize,
        lock: std::sync::Mutex<T>,
    }

    pub struct Guard<'a, T: ?Sized> {
        id: usize,
        guard: std::sync::MutexGuard<'a, T>,
    }

    impl<T> Mutex<T> {
        pub const fn new(t: T) -> Self {
            Self { id: AtomicUsize::new(0), lock: std::sync::Mutex::new(t) }
        }
    }

    impl<T: Default> Default for Mutex<T> {
        fn default() -> Self {
            Self::new(T::default())
        }
    }

    impl<T: ?Sized> Mutex<T> {
        fn id(&self) -> usize {
            let id = self.id.load(Ordering::Relaxed);
            if id != 0 {
                return id;
            }
            let new = NEXT.fetch_add(1, Ordering::Relaxed);
            self.id.compare_exchange(0, new, Ordering::Relaxed, Ordering::Relaxed).map_or_else(|had| had, |_| new)
        }

        #[track_caller]
        pub fn lock(&self) -> LockResult<Guard<'_, T>> {
            let (id, at) = (self.id(), Location::caller());
            taking(id, at);
            let guard = |guard| {
                held(id, at);
                Guard { id, guard }
            };
            self.lock.lock().map(guard).map_err(|e| PoisonError::new(guard(e.into_inner())))
        }

        /// Waits for nobody, so it makes no order; what is taken while it is held does.
        #[track_caller]
        #[allow(dead_code)]
        pub fn try_lock(&self) -> TryLockResult<Guard<'_, T>> {
            let (id, at) = (self.id(), Location::caller());
            let guard = |guard| {
                held(id, at);
                Guard { id, guard }
            };
            match self.lock.try_lock() {
                Ok(g) => Ok(guard(g)),
                Err(TryLockError::WouldBlock) => Err(TryLockError::WouldBlock),
                Err(TryLockError::Poisoned(e)) => Err(TryLockError::Poisoned(PoisonError::new(guard(e.into_inner())))),
            }
        }
    }

    impl<T: ?Sized + std::fmt::Debug> std::fmt::Debug for Mutex<T> {
        fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
            self.lock.fmt(f)
        }
    }

    impl<T: ?Sized> Deref for Guard<'_, T> {
        type Target = T;
        fn deref(&self) -> &T {
            &self.guard
        }
    }

    impl<T: ?Sized> DerefMut for Guard<'_, T> {
        fn deref_mut(&mut self) -> &mut T {
            &mut self.guard
        }
    }

    impl<T: ?Sized> Drop for Guard<'_, T> {
        fn drop(&mut self) {
            let _ = HELD.try_with(|h| {
                let mut h = h.borrow_mut();
                if let Some(i) = h.iter().rposition(|(id, _)| *id == self.id) {
                    h.remove(i);
                }
            });
        }
    }

    fn held(id: usize, at: Place) {
        let _ = HELD.try_with(|h| h.borrow_mut().push((id, at)));
    }

    fn taking(id: usize, at: Place) {
        let now = HELD.try_with(|h| h.borrow().clone()).unwrap_or_default();
        if now.is_empty() {
            return;
        }
        if let Some((_, first)) = now.iter().find(|(h, _)| *h == id) {
            return report(&format!(
                "a lock taken at {first} is taken again by the same thread at {at}: it stops here"
            ));
        }
        let mut found = Vec::new();
        {
            let mut all = ORDERS.lock().unwrap_or_else(PoisonError::into_inner);
            let all = all.get_or_insert_with(HashMap::new);
            for (h, first) in now {
                if all.contains_key(&(h, id)) {
                    continue;
                }
                if let Some(back) = way(all, id, h) {
                    found.push((first, back));
                }
                all.insert((h, id), (first, at));
            }
        }
        for (first, back) in found {
            let back: Vec<String> = back.iter().map(|(a, b)| format!("held from {a}, then {b}")).collect();
            report(&format!(
                "held from {first}, then {at}; the other way round: {}. Two threads doing both at once stop for good",
                back.join("; ")
            ));
        }
    }

    /// The orders seen that lead from the lock `from` to the lock `to`, if any do.
    fn way(all: &Orders, from: usize, to: usize) -> Option<Vec<(Place, Place)>> {
        let mut came: HashMap<usize, (usize, (Place, Place))> = HashMap::new();
        let mut next = vec![from];
        while let Some(at) = next.pop() {
            for ((a, b), places) in all {
                if *a == at && *b != from && !came.contains_key(b) {
                    came.insert(*b, (at, *places));
                    next.push(*b);
                }
            }
        }
        let (mut at, mut steps) = (to, Vec::new());
        while at != from {
            let (before, places) = came.get(&at)?;
            steps.push(*places);
            at = *before;
        }
        steps.reverse();
        Some(steps)
    }

    fn report(why: &str) {
        let line = format!("lock order: {why}");
        if cfg!(test) {
            panic!("{line}");
        }
        eprintln!("{line}");
        let log = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("target/lock-order.log");
        if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(log) {
            use std::io::Write;
            let _ = writeln!(f, "{line}");
        }
    }

    #[cfg(test)]
    mod tests {
        use super::Mutex;

        #[test]
        #[should_panic(expected = "the other way round")]
        fn two_orders_of_two_locks_are_reported_without_waiting_for_the_moment() {
            let (a, b) = (Mutex::new(1), Mutex::new(2));
            {
                let _a = a.lock().unwrap();
                let _b = b.lock().unwrap();
            }
            let _b = b.lock().unwrap();
            let _a = a.lock().unwrap();
        }

        #[test]
        #[should_panic(expected = "the other way round")]
        fn a_circle_through_a_third_lock_is_reported() {
            let (a, b, c) = (Mutex::new(1), Mutex::new(2), Mutex::new(3));
            for (x, y) in [(&a, &b), (&b, &c)] {
                let _x = x.lock().unwrap();
                let _y = y.lock().unwrap();
            }
            let _c = c.lock().unwrap();
            let _a = a.lock().unwrap();
        }

        #[test]
        fn one_order_and_a_try_are_fine() {
            let (a, b) = (Mutex::new(1), Mutex::new(2));
            for _ in 0..2 {
                let _a = a.lock().unwrap();
                *b.lock().unwrap() += 1;
            }
            let _b = b.lock().unwrap();
            assert!(a.try_lock().is_ok());
        }
    }
}
