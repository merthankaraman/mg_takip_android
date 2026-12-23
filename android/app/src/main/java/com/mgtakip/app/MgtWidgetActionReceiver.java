package com.mgtakip.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Executes quick controls from the home-screen widget. */
public class MgtWidgetActionReceiver extends BroadcastReceiver {

    public static final String ACTION_COMMAND = "com.mgtakip.app.action.WIDGET_COMMAND";
    public static final String ACTION_SENDING_TIMEOUT = "com.mgtakip.app.action.WIDGET_SENDING_TIMEOUT";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        if (ACTION_SENDING_TIMEOUT.equals(intent.getAction())) {
            MgtWidgetProvider.clearSendingState(context);
            MgtWidgetProvider.updateAll(context);
            return;
        }
        if (!ACTION_COMMAND.equals(intent.getAction())) return;
        String vin = intent.getStringExtra("vin");
        String command = intent.getStringExtra("command");
        if (vin == null || command == null || vin.isEmpty() || command.isEmpty()) return;
        int slot = intent.getIntExtra("slot", 0);
        runCommand(context, vin, command, slot);
    }

    /** Runs the command in the live WebView, or opens the app to apply it. */
    public static void runCommand(Context context, String vin, String command) {
        runCommand(context, vin, command, 0);
    }

    public static void runCommand(Context context, String vin, String command, int slot) {
        MgtWidgetProvider.markSending(context, vin, slot);
        if (MainActivity.runWidgetCommand(vin, command)) return;
        Intent launch = new Intent(context, MainActivity.class);
        launch.setFlags(
                Intent.FLAG_ACTIVITY_NEW_TASK
                        | Intent.FLAG_ACTIVITY_SINGLE_TOP
                        | Intent.FLAG_ACTIVITY_CLEAR_TOP
        );
        launch.putExtra("mgt_widget_vin", vin);
        launch.putExtra("mgt_widget_command", command);
        try {
            context.startActivity(launch);
        } catch (Exception ignored) {
            // Background launch restrictions: clear the indicator; app can retry from UI.
            MgtWidgetProvider.clearSendingState(context);
            MgtWidgetProvider.updateAll(context);
        }
    }
}
