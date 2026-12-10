use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub fn generate_pass_preview(user_id: &str, timestamp_sec: u64) -> String {
    let window = timestamp_sec / 30;
    format!("MDLE-{}-{}", user_id, window)
}