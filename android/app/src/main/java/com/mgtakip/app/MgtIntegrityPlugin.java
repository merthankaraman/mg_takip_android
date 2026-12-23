package com.mgtakip.app;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.play.core.integrity.IntegrityManager;
import com.google.android.play.core.integrity.IntegrityManagerFactory;
import com.google.android.play.core.integrity.IntegrityTokenRequest;

/** Bridges Google Play Integrity standard/classic token requests to the web layer. */
@CapacitorPlugin(name = "MgtIntegrity")
public class MgtIntegrityPlugin extends Plugin {

    @PluginMethod
    public void requestToken(PluginCall call) {
        String nonce = call.getString("nonce");
        String projectNumberRaw = call.getString("cloudProjectNumber");
        if (nonce == null || nonce.isEmpty() || projectNumberRaw == null || projectNumberRaw.isEmpty()) {
            call.reject("nonce ve cloudProjectNumber gerekli");
            return;
        }
        long cloudProjectNumber;
        try {
            cloudProjectNumber = Long.parseLong(projectNumberRaw.trim());
        } catch (NumberFormatException error) {
            call.reject("Geçersiz cloudProjectNumber");
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                IntegrityManager manager = IntegrityManagerFactory.create(getActivity());
                IntegrityTokenRequest request = IntegrityTokenRequest.builder()
                        .setCloudProjectNumber(cloudProjectNumber)
                        .setNonce(nonce)
                        .build();
                manager.requestIntegrityToken(request)
                        .addOnSuccessListener(response -> {
                            JSObject result = new JSObject();
                            result.put("token", response.token());
                            call.resolve(result);
                        })
                        .addOnFailureListener(error ->
                                call.reject("Play Integrity token alınamadı: " + error.getMessage(), error));
            } catch (Exception error) {
                call.reject("Play Integrity başlatılamadı: " + error.getMessage(), error);
            }
        });
    }
}
