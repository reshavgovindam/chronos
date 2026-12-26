use chronos::{Job, Phase::*};
fn job() -> Job {
    Job::parse(&[0, 3, 2, 8, 0, 1, 255, 3, 255, 255]).unwrap()
}
#[test]
fn edges() {
    for i in 0..=255 {
        assert_eq!(Job::parse(&[0, 1, 1, 1, 0, i, 255]).is_some(), i == 255)
    }
}
#[test]
fn bounded() {
    let mut j = job();
    for a in [1, 1, 0] {
        j.phase = Pending;
        j.settle(&[a])
    }
    assert_eq!(j.phase, Done);
    assert_eq!(j.runs, 0)
}
#[test]
fn replay_policy() {
    for a in 2..=255 {
        let mut j = job();
        for _ in 0..3 {
            j.phase = Pending;
            j.settle(&[a]);
            if a != 2 {
                assert_eq!(j.phase, Unknown);
                break;
            }
        }
        if a == 2 {
            assert_eq!(j.phase, Failed)
        }
    }
}
#[test]
#[should_panic]
fn pending_cancel() {
    let mut j = job();
    j.phase = Pending;
    j.control(3, 0, 0)
}
#[test]
fn timeout() {
    let mut j = job();
    j.phase = Pending;
    j.due = 10;
    j.control(5, 0, 10);
    assert_eq!(j.phase, Unknown)
}
#[test]
fn exhausted() {
    let mut j = job();
    j.phase = Pending;
    j.left = 0;
    j.settle(&[1]);
    assert_eq!(j.phase, Failed)
}

#[test]
fn uncertain_and_terminal_controls_fail_closed() {
    for phase in [Unknown, Done, Cancelled] {
        for op in 1..=6 {
            let mut j = job();
            j.phase = phase;
            let attempt = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                j.control(op, 1, u32::MAX)
            }));
            assert!(attempt.is_err());
            assert_eq!(j.phase, phase);
        }
    }
}
#[test]
fn every_budget_and_run_count_terminates_within_its_bound() {
    for budget in 1..=32 {
        for runs in 1..=8 {
            for answer in [0, 1, 2, 3, 255] {
                let mut j = Job::parse(&[0, 1, runs, budget, 0, 255, 255]).unwrap();
                let mut calls = 0;
                while j.phase == Queued {
                    assert!(j.left > 0);
                    calls += 1;
                    j.left -= 1;
                    j.phase = Pending;
                    j.settle(&[answer]);
                    assert!(j.retries <= 2 && j.runs <= runs && j.step == 0);
                }
                let (expected, n) = match answer {
                    0 | 1 if runs <= budget => (Done, runs),
                    0 | 1 => (Failed, budget),
                    2 => (Failed, budget.min(3)),
                    _ => (Unknown, 1),
                };
                assert_eq!((j.phase, calls), (expected, n));
            }
        }
    }
}
