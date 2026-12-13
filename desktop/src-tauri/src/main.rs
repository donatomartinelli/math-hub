// math-hub per Windows: una finestra sull'app del sito, con le dispense gia' dentro.
// La pagina non riceve nessun comando nativo: tutto quello che serve in piu' (link esterni, dimensioni
// della finestra, una sola istanza) sta qui.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::{webview::NewWindowResponse, AppHandle, Manager, Url, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

const SITE: &str = "https://donatomartinelli.github.io/math-hub";

// Le pagine dell'app vivono in http://tauri.localhost/app/
fn is_local(url: &Url) -> bool {
    url.scheme() == "tauri" || url.host_str() == Some("tauri.localhost")
}

// Tutto il resto si apre nel browser. Un indirizzo interno fuori da /app/ (per esempio la presentazione, "../")
// corrisponde alla stessa pagina del sito.
fn open_outside(app: &AppHandle, url: &Url) {
    let target = if is_local(url) { format!("{SITE}{}", url.path()) } else { url.to_string() };
    if target.starts_with("https://") || target.starts_with("http://") || target.starts_with("mailto:") {
        let _ = app.opener().open_url(target, None::<&str>);
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let (nav, new) = (app.handle().clone(), app.handle().clone());
            let version = app.package_info().version.to_string();
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("app/index.html".into()))
                .title("math-hub")
                .inner_size(1280.0, 840.0)
                .min_inner_size(380.0, 520.0)
                .background_color(tauri::window::Color(0, 0, 0, 255))
                .theme(Some(tauri::Theme::Dark))
                .initialization_script(format!("window.__MATH_HUB_DESKTOP__ = {{ version: '{version}' }};"))
                .on_navigation(move |url| {
                    let inside = url.scheme() == "about" || url.scheme() == "blob" || (is_local(url) && url.path().starts_with("/app/"));
                    if !inside {
                        open_outside(&nav, url);
                    }
                    inside
                })
                .on_new_window(move |url, _| {
                    open_outside(&new, &url);
                    NewWindowResponse::Deny
                })
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("avvio di math-hub non riuscito");
}
