package com.mgtakip.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.util.Log;

/** Keeps the process alive while the user permits background polling and drives JS sync ticks. */
public class MgtPollService extends Service {

    private static final String CHANNEL_ID = "mgt_polling";
    private static final int NOTIFICATION_ID = 2107;
    private static volatile boolean running = false;
    private PowerManager.WakeLock wakeLock;

    public static boolean isRunning() {
        return running;
    }

    private final Handler handler = new Handler(Looper.getMainLooper());
    private long intervalMs = 60_000L;
    private boolean scheduled = false;

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            Log.d("MgtPoll", "tick alive=" + MainActivity.isAlive());
            if (!MainActivity.isAlive()) {
                stopSelf();
                return;
            }
            MainActivity.runBackgroundSync();
            if (scheduled) handler.postDelayed(this, intervalMs);
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        running = true;
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "mgtakip:background-sync");
            wakeLock.setReferenceCounted(false);
            wakeLock.acquire();
        }
        createChannel();
        Notification.Builder builder = Build.VERSION.SDK_INT >= 26
            ? new Notification.Builder(this, CHANNEL_ID)
            : new Notification.Builder(this);
        PendingIntent pending = PendingIntent.getActivity(
            this,
            0,
            new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        builder
            .setSmallIcon(R.drawable.ic_widget_charge)
            .setContentTitle("MG Takip")
            .setContentText("Araç verileri arka planda güncelleniyor")
            .setContentIntent(pending)
            .setOngoing(true)
            .setCategory(Notification.CATEGORY_SERVICE);
        startForeground(NOTIFICATION_ID, builder.build());
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null) {
            intervalMs = Math.max(15_000L, intent.getLongExtra("intervalMs", 60_000L));
        }
        if (!scheduled) {
            scheduled = true;
            handler.postDelayed(tick, intervalMs);
        }
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        running = false;
        handler.removeCallbacks(tick);
        scheduled = false;
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        wakeLock = null;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID,
            "Araç verileri",
            NotificationManager.IMPORTANCE_LOW
        );
        channel.setDescription("MG Takip arka plan veri güncellemesi");
        manager.createNotificationChannel(channel);
    }
}
