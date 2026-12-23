package com.mgtakip.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONObject;

import java.io.File;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** Tesla-style home screen widget: status, paint preview and three quick controls. */
public class MgtWidgetProvider extends AppWidgetProvider {

    public static final String PREFS = "mgt_widget";
    public static final String KEY_SNAPSHOT = "snapshot";
    public static final String KEY_SENDING_VIN = "sending_vin";
    public static final String KEY_SENDING_SLOT = "sending_slot";
    public static final String KEY_SENDING_UNTIL = "sending_until";

    private static final long SENDING_TIMEOUT_MS = 8_000L;

    private static final int COLOR_TEXT = Color.parseColor("#F2F5F7");
    private static final int COLOR_DIM = Color.parseColor("#9AA7B4");
    private static final int COLOR_FAINT = Color.parseColor("#6F7D8A");
    private static final int COLOR_ACCENT = Color.parseColor("#35D399");
    private static final int COLOR_AMBER = Color.parseColor("#F5B942");
    private static final int COLOR_DISABLED = Color.parseColor("#7D8B98");

    public static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, MgtWidgetProvider.class));
        for (int id : ids) updateWidget(context, manager, id);
    }

    /** Shows a sending state/spinner on the widget until the command finishes or times out. */
    public static void markSending(Context context, String vin, int slot) {
        long until = System.currentTimeMillis() + SENDING_TIMEOUT_MS;
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit()
                .putString(KEY_SENDING_VIN, vin == null ? "" : vin)
                .putInt(KEY_SENDING_SLOT, slot)
                .putLong(KEY_SENDING_UNTIL, until)
                .apply();
        updateAll(context);
        Handler handler = new Handler(Looper.getMainLooper());
        handler.postDelayed(() -> {
            SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            if (prefs.getLong(KEY_SENDING_UNTIL, 0L) <= System.currentTimeMillis()) {
                clearSendingState(context);
                updateAll(context);
            }
        }, SENDING_TIMEOUT_MS + 150);
        scheduleSendingTimeout(context, until);
    }

    /** Backup timeout so the spinner clears even if the process is killed. */
    private static void scheduleSendingTimeout(Context context, long until) {
        AlarmManager alarm = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarm == null) return;
        Intent intent = new Intent(context, MgtWidgetActionReceiver.class);
        intent.setAction(MgtWidgetActionReceiver.ACTION_SENDING_TIMEOUT);
        PendingIntent pending = PendingIntent.getBroadcast(
                context,
                9001,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        try {
            alarm.set(AlarmManager.RTC_WAKEUP, until + 150, pending);
        } catch (Exception ignored) {
            // The in-process handler still clears the indicator.
        }
    }

    public static void clearSendingState(Context context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit()
                .remove(KEY_SENDING_VIN)
                .remove(KEY_SENDING_SLOT)
                .remove(KEY_SENDING_UNTIL)
                .apply();
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int id : appWidgetIds) updateWidget(context, appWidgetManager, id);
    }

    private static void updateWidget(Context context, AppWidgetManager manager, int widgetId) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String raw = prefs.getString(KEY_SNAPSHOT, "");
        JSONObject snapshot = null;
        if (raw != null && !raw.isEmpty()) {
            try {
                snapshot = new JSONObject(raw);
            } catch (Exception ignored) {
                snapshot = null;
            }
        }
        manager.updateAppWidget(widgetId, buildViews(context, snapshot, widgetId));
    }

    private static RemoteViews buildViews(Context context, JSONObject data, int widgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_mgt);

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setFlags(
                Intent.FLAG_ACTIVITY_NEW_TASK
                        | Intent.FLAG_ACTIVITY_SINGLE_TOP
                        | Intent.FLAG_ACTIVITY_CLEAR_TOP
        );
        PendingIntent openIntentPending = PendingIntent.getActivity(
                context,
                widgetId * 10,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_root, openIntentPending);

        boolean empty = data == null || data.optBoolean("empty", true);
        if (empty) {
            String title = data != null && !data.optString("title", "").isEmpty()
                    ? data.optString("title")
                    : "MG Takip";
            String message = data != null && !data.optString("message", "").isEmpty()
                    ? data.optString("message")
                    : "Uygulamayı açın";
            views.setTextViewText(R.id.widget_title, title);
            views.setTextViewText(R.id.widget_status, "");
            views.setTextViewText(R.id.widget_soc, "—");
            views.setTextViewText(R.id.widget_range, message);
            views.setTextViewText(R.id.widget_power, "");
            views.setViewVisibility(R.id.widget_power, View.GONE);
            views.setTextViewText(R.id.widget_updated, "");
            views.setViewVisibility(R.id.widget_sending, View.GONE);
            views.setViewVisibility(R.id.widget_actions, View.GONE);
            views.setImageViewBitmap(R.id.widget_car_image, drawCar(context, "#9AA7B4"));
            return views;
        }

        String vin = data.optString("vin", "");
        String title = data.optString("title", "MG Takip");
        boolean charging = data.optBoolean("charging", false);
        boolean gunConnected = data.optBoolean("gunConnected", false);
        boolean driving = data.optBoolean("driving", false);
        boolean demo = data.optBoolean("demo", false);
        int locked = data.isNull("locked") ? -1 : data.optInt("locked", -1);
        int climateOn = data.isNull("climateOn") ? -1 : data.optInt("climateOn", -1);
        double soc = data.isNull("soc") ? Double.NaN : data.optDouble("soc", Double.NaN);
        double rangeKm = data.isNull("rangeKm") ? Double.NaN : data.optDouble("rangeKm", Double.NaN);
        double powerKw = data.isNull("chargingPowerKw")
                ? Double.NaN
                : data.optDouble("chargingPowerKw", Double.NaN);
        int remainingMin = data.isNull("chargeRemainingMin")
                ? -1
                : data.optInt("chargeRemainingMin", -1);

        boolean sending = false;
        int sendingSlot = 0;
        {
            SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            long until = prefs.getLong(KEY_SENDING_UNTIL, 0L);
            String sendingVin = prefs.getString(KEY_SENDING_VIN, "");
            if (until > System.currentTimeMillis() && vin.equals(sendingVin)) {
                sending = true;
                sendingSlot = prefs.getInt(KEY_SENDING_SLOT, 0);
            }
        }

        views.setTextViewText(R.id.widget_title, title);

        String status;
        int statusColor;
        if (sending) {
            status = "Gönderiliyor…";
            statusColor = COLOR_ACCENT;
        } else if (driving) {
            status = "Sürüşte";
            statusColor = COLOR_ACCENT;
        } else if (charging) {
            status = remainingMin > 0
                    ? "Şarj oluyor · " + formatRemainingMinutes(remainingMin) + " kaldı"
                    : "Şarj oluyor";
            statusColor = COLOR_ACCENT;
        } else if (gunConnected) {
            status = "Kablo takılı · Şarj olmuyor";
            statusColor = COLOR_AMBER;
        } else if (locked == 0) {
            status = "Kapı kilidi açık";
            statusColor = COLOR_AMBER;
        } else if (climateOn == 1) {
            status = "Klima açık";
            statusColor = COLOR_AMBER;
        } else if (locked == 1) {
            status = "Uykuda";
            statusColor = COLOR_DIM;
        } else {
            status = demo ? "Demo" : "Güncel";
            statusColor = COLOR_FAINT;
        }
        views.setTextViewText(R.id.widget_status, status);
        views.setTextColor(R.id.widget_status, statusColor);
        views.setViewVisibility(R.id.widget_sending, sending ? View.VISIBLE : View.GONE);
        views.setViewVisibility(R.id.widget_actions, View.VISIBLE);

        if (Double.isNaN(soc)) {
            views.setTextViewText(R.id.widget_soc, "—");
            views.setProgressBar(R.id.widget_soc_bar, 100, 0, false);
        } else {
            double clampedSoc = Math.max(0, Math.min(100, soc));
            int roundedSoc = (int) Math.round(clampedSoc);
            views.setTextViewText(
                    R.id.widget_soc,
                    String.format(Locale.US, "%%%.1f", clampedSoc)
            );
            views.setProgressBar(R.id.widget_soc_bar, 100, roundedSoc, false);
        }
        views.setTextViewText(
                R.id.widget_range,
                Double.isNaN(rangeKm) ? "" : String.format(Locale.US, "%d km", Math.round(rangeKm))
        );
        if (charging && !Double.isNaN(powerKw)) {
            views.setTextViewText(
                    R.id.widget_power,
                    String.format(Locale.US, "%.1f kW", powerKw)
            );
            views.setViewVisibility(R.id.widget_power, View.VISIBLE);
        } else {
            views.setTextViewText(R.id.widget_power, "");
            views.setViewVisibility(R.id.widget_power, View.GONE);
        }
        long updatedAt = data.optLong("updatedAt", 0L);
        if (updatedAt > 0) {
            String time = new SimpleDateFormat("HH:mm", new Locale("tr", "TR"))
                    .format(new Date(updatedAt));
            views.setTextViewText(
                    R.id.widget_updated,
                    String.format(Locale.US, "Son güncelleme %s", time)
            );
        } else {
            views.setTextViewText(R.id.widget_updated, "");
        }

        Bitmap carBitmap = null;
        if (data.optBoolean("hasCustomImage", false)) {
            carBitmap = loadCustomCar(context, vin);
        }
        if (carBitmap == null) {
            carBitmap = drawCar(context, data.optString("colourHex", "#9AA7B4"));
        }
        views.setImageViewBitmap(R.id.widget_car_image, carBitmap);

        boolean lockEnabled = data.optBoolean("lockEnabled", false);
        boolean climateEnabled = data.optBoolean("climateEnabled", false);
        boolean chargeEnabled = data.optBoolean("chargeEnabled", false);

        setupAction(
                context,
                views,
                widgetId,
                1,
                R.id.widget_lock,
                R.id.widget_lock_icon,
                R.id.widget_lock_label,
                vin,
                data.optString("lockCommand", ""),
                data.optString("lockLabel", "Kilitle"),
                lockEnabled,
                locked == 0 ? R.drawable.ic_widget_unlock : R.drawable.ic_widget_lock,
                false,
                true
        );
        setupAction(
                context,
                views,
                widgetId,
                2,
                R.id.widget_climate,
                R.id.widget_climate_icon,
                R.id.widget_climate_label,
                vin,
                data.optString("climateCommand", ""),
                data.optString("climateLabel", "Klima aç"),
                climateEnabled,
                R.drawable.ic_widget_climate,
                climateOn == 1,
                false
        );
        setupAction(
                context,
                views,
                widgetId,
                3,
                R.id.widget_charge,
                R.id.widget_charge_icon,
                R.id.widget_charge_label,
                vin,
                data.optString("chargeCommand", ""),
                data.optString("chargeLabel", "Şarjı başlat"),
                chargeEnabled,
                R.drawable.ic_widget_charge,
                charging,
                true
        );
        if (sending && sendingSlot > 0) {
            int labelId = sendingSlot == 1
                    ? R.id.widget_lock_label
                    : sendingSlot == 2
                            ? R.id.widget_climate_label
                            : R.id.widget_charge_label;
            int containerId = sendingSlot == 1
                    ? R.id.widget_lock
                    : sendingSlot == 2
                            ? R.id.widget_climate
                            : R.id.widget_charge;
            views.setInt(
                    containerId,
                    "setBackgroundResource",
                    R.drawable.widget_action_active_bg
            );
            views.setTextViewText(labelId, "Gönderiliyor…");
            views.setTextColor(labelId, COLOR_ACCENT);
        }
        return views;
    }

    private static void setupAction(
            Context context,
            RemoteViews views,
            int widgetId,
            int slot,
            int containerId,
            int iconId,
            int labelId,
            String vin,
            String command,
            String label,
            boolean enabled,
            int iconRes,
            boolean active,
            boolean confirm
    ) {
        views.setTextViewText(labelId, label);
        views.setImageViewResource(iconId, iconRes);
        views.setInt(containerId, "setBackgroundResource", R.drawable.widget_action_bg);
        int iconColor = !enabled ? COLOR_DISABLED : active ? COLOR_ACCENT : COLOR_TEXT;
        views.setInt(iconId, "setColorFilter", iconColor);
        views.setTextColor(
                labelId,
                !enabled ? COLOR_DISABLED : active ? COLOR_ACCENT : Color.parseColor("#C6D0D9")
        );
        views.setBoolean(containerId, "setEnabled", enabled);
        if (!enabled || command.isEmpty()) return;

        int requestCode = widgetId * 10 + slot;
        PendingIntent pending;
        if (confirm) {
            Intent intent = new Intent(context, MgtWidgetConfirmActivity.class);
            intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_MULTIPLE_TASK);
            intent.putExtra("vin", vin);
            intent.putExtra("command", command);
            intent.putExtra("label", label);
            intent.putExtra("widgetId", widgetId);
            intent.putExtra("slot", slot);
            pending = PendingIntent.getActivity(
                    context,
                    requestCode,
                    intent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
        } else {
            Intent intent = new Intent(context, MgtWidgetActionReceiver.class);
            intent.setAction(MgtWidgetActionReceiver.ACTION_COMMAND);
            intent.putExtra("vin", vin);
            intent.putExtra("command", command);
            intent.putExtra("widgetId", widgetId);
            intent.putExtra("slot", slot);
            pending = PendingIntent.getBroadcast(
                    context,
                    requestCode,
                    intent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
        }
        views.setOnClickPendingIntent(containerId, pending);
    }

    private static String formatRemainingMinutes(int minutes) {
        if (minutes >= 60) {
            int hours = minutes / 60;
            int rem = minutes % 60;
            return rem > 0
                    ? String.format(Locale.US, "%d sa %d dk", hours, rem)
                    : String.format(Locale.US, "%d sa", hours);
        }
        return String.format(Locale.US, "%d dk", minutes);
    }

    // ---------------------------------------------------------------- car art

    /** App-private file holding the user's uploaded car photo for the widget. */
    public static File vehicleImageFile(Context context, String vin) {
        String safe = vin == null ? "" : vin.replaceAll("[^A-Za-z0-9_-]", "_");
        if (safe.isEmpty()) safe = "default";
        return new File(context.getFilesDir(), "widget-car-" + safe + ".img");
    }

    private static Bitmap loadCustomCar(Context context, String vin) {
        File file = vehicleImageFile(context, vin);
        if (!file.exists() || file.length() == 0) return null;
        try {
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeFile(file.getAbsolutePath(), bounds);
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null;
            int sample = 1;
            while (bounds.outWidth / (sample * 2) >= 840
                    && bounds.outHeight / (sample * 2) >= 446) {
                sample *= 2;
            }
            BitmapFactory.Options options = new BitmapFactory.Options();
            options.inSampleSize = sample;
            Bitmap source = BitmapFactory.decodeFile(file.getAbsolutePath(), options);
            if (source == null) return null;
            int width = 420;
            int height = 223;
            Bitmap result = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(result);
            Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
            float scale = Math.min(
                    (float) width / source.getWidth(),
                    (float) height / source.getHeight()
            );
            float drawWidth = source.getWidth() * scale;
            float drawHeight = source.getHeight() * scale;
            float left = (width - drawWidth) / 2f;
            float top = (height - drawHeight) / 2f;
            canvas.drawBitmap(
                    source,
                    null,
                    new RectF(left, top, left + drawWidth, top + drawHeight),
                    paint
            );
            source.recycle();
            return result;
        } catch (Exception error) {
            return null;
        }
    }

    /**
     * Composites the same neutral MG4 hero render and paint mask used by the app,
     * so the widget shows the real vehicle rather than a generic silhouette.
     */
    private static Bitmap drawCar(Context context, String colourHex) {
        int width = 420;
        int height = 223;
        int paintColor;
        try {
            paintColor = Color.parseColor(colourHex);
        } catch (Exception error) {
            paintColor = Color.parseColor("#9AA7B4");
        }
        Bitmap source = BitmapFactory.decodeResource(context.getResources(), R.drawable.mg4_hero);
        Bitmap maskSource = BitmapFactory.decodeResource(context.getResources(), R.drawable.mg4_hero_paint);
        if (source == null || maskSource == null) {
            Bitmap fallback = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
            fallback.eraseColor(Color.TRANSPARENT);
            return fallback;
        }
        Bitmap base = Bitmap.createScaledBitmap(source, width, height, true);
        Bitmap mask = Bitmap.createScaledBitmap(maskSource, width, height, true);
        if (base != source) source.recycle();
        if (mask != maskSource) maskSource.recycle();
        Bitmap result = base.copy(Bitmap.Config.ARGB_8888, true);
        base.recycle();
        if (result == null) return mask;

        int[] basePixels = new int[width * height];
        int[] maskPixels = new int[width * height];
        result.getPixels(basePixels, 0, width, 0, 0, width, height);
        mask.getPixels(maskPixels, 0, width, 0, 0, width, height);
        mask.recycle();

        int pr = Color.red(paintColor);
        int pg = Color.green(paintColor);
        int pb = Color.blue(paintColor);
        for (int i = 0; i < basePixels.length; i++) {
            int pixel = basePixels[i];
            int alphaBase = Color.alpha(pixel);
            if (alphaBase == 0) continue;
            int maskAlpha = Color.alpha(maskPixels[i]);
            if (maskAlpha == 0) continue;
            int r = Color.red(pixel);
            int g = Color.green(pixel);
            int b = Color.blue(pixel);
            int tintedR = (r * pr) / 255;
            int tintedG = (g * pg) / 255;
            int tintedB = (b * pb) / 255;
            int mixR = (r * (255 - maskAlpha) + tintedR * maskAlpha) / 255;
            int mixG = (g * (255 - maskAlpha) + tintedG * maskAlpha) / 255;
            int mixB = (b * (255 - maskAlpha) + tintedB * maskAlpha) / 255;
            basePixels[i] = Color.argb(alphaBase, mixR, mixG, mixB);
        }
        result.setPixels(basePixels, 0, width, 0, 0, width, height);
        return result;
    }
}
