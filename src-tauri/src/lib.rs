// Ayat & Science (Sci-QH) — Tauri v2 shell.
// The web frontend is the whole app; this shell only hosts it natively.
// Quran text is fetched at runtime through the deployed backend proxy
// (/api/quran/*) and cached on-device by the frontend (IndexedDB Content
// Sync). No Quran Foundation secret ever ships in this binary.

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_notification::init())
        .run(tauri::generate_context!())
        .expect("error while running Ayat & Science");
}
