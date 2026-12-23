package com.mgtakip.app;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/** Starts/stops the foreground polling service used for background local/server sync ticks. */
@CapacitorPlugin(
        name = "MgtBackground",
        permissions = {
                @Permission(
                        alias = "notifications",
                        strings = { Manifest.permission.POST_NOTIFICATIONS }
                )
        }
)
public class MgtBackgroundPlugin extends Plugin {

    private boolean pendingStart = false;
    private long pendingIntervalMs = 60_000L;

    @PluginMethod
    public void start(PluginCall call) {
        long intervalMs = call.getLong("intervalMs", 60_000L);
        if (intervalMs < 15_000L) intervalMs = 15_000L;
        if (Build.VERSION.SDK_INT >= 33
                && getPermissionState("notifications") != PermissionState.GRANTED) {
            pendingStart = true;
            pendingIntervalMs = intervalMs;
            requestPermissionForAlias("notifications", call, "notificationsPermissionCallback");
            return;
        }
        startService(call, intervalMs);
    }

    @PermissionCallback
    private void notificationsPermissionCallback(PluginCall call) {
        boolean shouldStart = pendingStart;
        long intervalMs = pendingIntervalMs;
        pendingStart = false;
        if (!shouldStart) {
            if (call != null) call.resolve();
            return;
        }
        startService(call, intervalMs);
    }

    private void startService(PluginCall call, long intervalMs) {
        Intent intent = new Intent(getContext(), MgtPollService.class);
        intent.putExtra("intervalMs", intervalMs);
        try {
            ContextCompat.startForegroundService(getContext(), intent);
            if (call != null) call.resolve();
        } catch (Exception error) {
            if (call != null) {
                call.reject("Arka plan servisi başlatılamadı: " + error.getMessage(), error);
            }
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        try {
            getContext().stopService(new Intent(getContext(), MgtPollService.class));
        } catch (Exception ignored) {
            // Service was not running.
        }
        call.resolve();
    }

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(statusObject());
    }

    @PluginMethod
    public void requestNotifications(PluginCall call) {
        if (Build.VERSION.SDK_INT < 33
                || getPermissionState("notifications") == PermissionState.GRANTED) {
            call.resolve(statusObject());
            return;
        }
        requestPermissionForAlias("notifications", call, "notificationsOnlyCallback");
    }

    @PermissionCallback
    private void notificationsOnlyCallback(PluginCall call) {
        if (call != null) call.resolve(statusObject());
    }

    @PluginMethod
    public void requestBatteryExemption(PluginCall call) {
        Context context = getContext();
        PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        if (pm != null && pm.isIgnoringBatteryOptimizations(context.getPackageName())) {
            call.resolve(statusObject());
            return;
        }
        try {
            Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
            intent.setData(Uri.parse("package:" + context.getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
        } catch (Exception error) {
            try {
                Intent fallback = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(fallback);
            } catch (Exception ignored) {
                // System settings screen is unavailable on this device.
            }
        }
        call.resolve(statusObject());
    }

    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
            intent.putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception error) {
            call.reject("Bildirim ayarları açılamadı.", error);
        }
    }

    private JSObject statusObject() {
        Context context = getContext();
        boolean notificationsGranted = Build.VERSION.SDK_INT < 33
                || ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED;
        PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        boolean ignoringBattery = pm != null
                && pm.isIgnoringBatteryOptimizations(context.getPackageName());
        JSObject result = new JSObject();
        result.put("notificationsGranted", notificationsGranted);
        result.put(
                "notificationsPermission",
                notificationsGranted ? "granted" : "denied"
        );
        result.put("ignoringBatteryOptimizations", ignoringBattery);
        result.put("serviceRunning", MgtPollService.isRunning());
        result.put("sdkInt", Build.VERSION.SDK_INT);
        return result;
    }
}
