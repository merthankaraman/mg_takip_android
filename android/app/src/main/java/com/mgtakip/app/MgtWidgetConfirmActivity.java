package com.mgtakip.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.os.Bundle;

/** Confirmation dialog for widget actions that lock/unlock or start/stop charging. */
public class MgtWidgetConfirmActivity extends Activity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Intent intent = getIntent();
        String vin = intent != null ? intent.getStringExtra("vin") : null;
        String command = intent != null ? intent.getStringExtra("command") : null;
        String label = intent != null ? intent.getStringExtra("label") : null;
        int slot = intent != null ? intent.getIntExtra("slot", 0) : 0;
        if (vin == null || command == null || vin.isEmpty() || command.isEmpty()) {
            finish();
            return;
        }
        String title = label == null || label.isEmpty() ? "MG Takip" : label;
        AlertDialog dialog = new AlertDialog.Builder(this)
                .setTitle(title)
                .setMessage("Bu komutu araca göndermek istediğinize emin misiniz?")
                .setPositiveButton("Evet, gönder", (d, which) -> {
                    MgtWidgetActionReceiver.runCommand(this, vin, command, slot);
                    finish();
                })
                .setNegativeButton("Vazgeç", (d, which) -> finish())
                .setOnCancelListener(d -> finish())
                .create();
        dialog.show();
    }
}
