use nullora_policy::SpeedPreset;
use std::time::Duration;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Speed {
    pub interval: Duration,
    pub after_fail: Duration,
    pub timeout: Duration,
    pub threshold: u32,
}

pub fn speed(preset: SpeedPreset, own_vds: bool, public_interval: Duration) -> Speed {
    let ms = Duration::from_millis;
    let base = match (preset, own_vds) {
        (SpeedPreset::Instant, true) => Speed {
            interval: ms(1000),
            after_fail: ms(1000),
            timeout: ms(800),
            threshold: 2,
        },
        (SpeedPreset::Instant, false) | (SpeedPreset::Fast, _) => Speed {
            interval: ms(5000),
            after_fail: ms(1000),
            timeout: ms(2000),
            threshold: 2,
        },
        (SpeedPreset::Balance, _) => Speed {
            interval: ms(8000),
            after_fail: ms(1000),
            timeout: ms(2300),
            threshold: 2,
        },
        (SpeedPreset::Eco, _) => Speed {
            interval: ms(15000),
            after_fail: ms(2000),
            timeout: ms(3000),
            threshold: 2,
        },
    };
    if own_vds {
        base
    } else {
        Speed {
            interval: base.interval.max(public_interval),
            after_fail: base.after_fail.max(public_interval),
            ..base
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fast_is_the_default_preset_from_section_7() {
        let s = speed(SpeedPreset::Fast, true, Duration::from_secs(30));
        assert_eq!(s.interval, Duration::from_secs(5));
        assert_eq!(s.after_fail, Duration::from_secs(1));
        assert_eq!(s.threshold, 2);
    }

    #[test]
    fn instant_needs_own_vds() {
        let with = speed(SpeedPreset::Instant, true, Duration::from_secs(30));
        assert_eq!(with.interval, Duration::from_secs(1));
        let without = speed(SpeedPreset::Instant, false, Duration::from_secs(30));
        assert!(without.interval >= Duration::from_secs(30));
    }

    #[test]
    fn public_addresses_are_never_polled_faster_than_30_s() {
        for p in [SpeedPreset::Fast, SpeedPreset::Balance, SpeedPreset::Eco] {
            let s = speed(p, false, Duration::from_secs(30));
            assert!(
                s.interval >= Duration::from_secs(30) && s.after_fail >= Duration::from_secs(30)
            );
        }
    }
}
