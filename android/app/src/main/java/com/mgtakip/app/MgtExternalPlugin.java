package com.mgtakip.app;

import android.content.Intent;
import android.net.Uri;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Opens web-only pages (registration, account deletion, etc.) in the device browser.
 * The app's local origin is https://mgtakip.online for Android autofill, so same-origin
 * window.location navigations would be served by the local WebView instead of the server.
 */
@CapacitorPlugin(name = "MgtExternal")
public class MgtExternalPlugin extends Plugin {

    @PluginMethod
    public void openUrl(PluginCall call) {
        String url = call.getString("url", "");
        if (!url.startsWith("https://") && !url.startsWith("http://")) {
            call.reject("Geçersiz adres");
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception error) {
            call.reject("Tarayıcı açılamadı");
        }
    }
}
