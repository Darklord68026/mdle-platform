use hmac::{Hmac, Mac};
use sha2::Sha256;
use wasm_bindgen::prelude::*;

type HmacSha256 = Hmac<Sha256>;

#[wasm_bindgen]
pub fn generate_dynamic_pass(user_id: &str, pass_secret: &str, timestamp_sec: u64) -> String {
    let window = timestamp_sec / 30;
    let payload = format!("{}:{}", user_id, window);

    let mut mac = HmacSha256::new_from_slice(pass_secret.as_bytes())
        .expect("HMAC accepte toute longueur de clé");
    mac.update(payload.as_bytes());

    let signature_hex = hex::encode(mac.finalize().into_bytes());
    format!("{}.{}.{}", user_id, window, signature_hex)
}

#[wasm_bindgen]
pub fn get_pass_remaining_seconds(timestamp_sec: u64) -> u32 {
    (30 - (timestamp_sec % 30)) as u32
}