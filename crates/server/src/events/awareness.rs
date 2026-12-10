use serde_json::Value;

const MAX_KEY_LENGTH: usize = 64;
const MAX_STATE_BYTES: usize = 1024;

fn is_valid_key(key: &str) -> bool {
    key.len() <= MAX_KEY_LENGTH
        && key.starts_with(|c: char| c.is_ascii_lowercase())
        && key
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, '/' | '-' | '_'))
}

fn is_small_enough(state: &Value) -> bool {
    serde_json::to_vec(state).is_ok_and(|bytes| bytes.len() <= MAX_STATE_BYTES)
}

pub fn is_valid(key: &str, state: Option<&Value>) -> bool {
    is_valid_key(key) && state.is_none_or(is_small_enough)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn accepts_namespaced_keys_and_small_states() {
        assert!(is_valid(
            "grid-map/pointer",
            Some(&json!({ "x": 1, "y": 2 }))
        ));
        assert!(is_valid("grid-map/pointer", None));
    }

    #[test]
    fn rejects_malformed_keys() {
        for key in ["", "Grid-map", "/pointer", "grid map", &"a".repeat(65)] {
            assert!(!is_valid(key, None), "{key:?}");
        }
    }

    #[test]
    fn rejects_large_states() {
        assert!(!is_valid("k", Some(&json!("x".repeat(MAX_STATE_BYTES)))));
    }
}
