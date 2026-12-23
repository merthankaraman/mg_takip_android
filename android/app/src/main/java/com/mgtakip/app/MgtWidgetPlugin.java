package com.mgtakip.app;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.os.Build;
import android.util.Base64;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;

/** Receives the lightweight widget snapshot from the JS data layer. */
@CapacitorPlugin(name = "MgtWidget")
public class MgtWidgetPlugin extends Plugin {

    @PluginMethod
    public void update(PluginCall call) {
        String snapshot = call.getString("snapshot");
        if (snapshot == null) snapshot = "{}";
        getContext()
                .getSharedPreferences(MgtWidgetProvider.PREFS, Context.MODE_PRIVATE)
                .edit()
                .putString(MgtWidgetProvider.KEY_SNAPSHOT, snapshot)
                .apply();
        MgtWidgetProvider.updateAll(getContext());
        call.resolve();
    }

    @PluginMethod
    public void setVehicleImage(PluginCall call) {
        String vin = call.getString("vin");
        String dataUrl = call.getString("dataUrl");
        if (vin == null || vin.trim().isEmpty()) {
            call.reject("vin gerekli");
            return;
        }
        try {
            File target = MgtWidgetProvider.vehicleImageFile(getContext(), vin.trim());
            if (dataUrl == null || dataUrl.isEmpty()) {
                if (target.exists()) target.delete();
            } else {
                int comma = dataUrl.indexOf(',');
                String encoded = comma >= 0 ? dataUrl.substring(comma + 1) : dataUrl;
                byte[] bytes = Base64.decode(encoded, Base64.DEFAULT);
                if (bytes.length == 0 || bytes.length > 2_000_000) {
                    call.reject("Geçersiz görsel verisi");
                    return;
                }
                File parent = target.getParentFile();
                if (parent != null && !parent.exists()) parent.mkdirs();
                File temp = new File(parent, target.getName() + ".tmp");
                try (FileOutputStream output = new FileOutputStream(temp)) {
                    output.write(bytes);
                }
                if (target.exists()) target.delete();
                if (!temp.renameTo(target)) {
                    try (FileOutputStream output = new FileOutputStream(target)) {
                        output.write(bytes);
                    }
                    temp.delete();
                }
            }
            MgtWidgetProvider.updateAll(getContext());
            call.resolve();
        } catch (Exception error) {
            call.reject("Araç görseli kaydedilemedi: " + error.getMessage(), error);
        }
    }

    @PluginMethod
    public void clearSending(PluginCall call) {
        MgtWidgetProvider.clearSendingState(getContext());
        MgtWidgetProvider.updateAll(getContext());
        call.resolve();
    }

    @PluginMethod
    public void requestPin(PluginCall call) {
        try {
            Context context = getContext();
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            if (Build.VERSION.SDK_INT < 26 || !manager.isRequestPinAppWidgetSupported()) {
                call.reject("Bu başlatıcı widget ekleme isteğini desteklemiyor.");
                return;
            }
            ComponentName provider = new ComponentName(context, MgtWidgetProvider.class);
            if (manager.requestPinAppWidget(provider, null, null)) {
                call.resolve();
                return;
            }
            call.reject("Widget ekleme ekranı açılamadı.");
        } catch (Exception error) {
            call.reject(
                    "Widget eklenemedi. Ana ekranınıza uzun basıp widget menüsünden ekleyebilirsiniz.",
                    error
            );
        }
    }
}
