package com.mgtakip.app;

import android.speech.tts.TextToSpeech;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.Locale;

/** Speaks short answers for voice/Assistant-triggered commands in Turkish. */
@CapacitorPlugin(name = "MgtVoice")
public class MgtVoicePlugin extends Plugin {

    private TextToSpeech tts;
    private boolean ready = false;
    private String pendingText;

    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text", "");
        if (text == null || text.trim().isEmpty()) {
            call.resolve();
            return;
        }
        if (getActivity() != null) {
            getActivity().runOnUiThread(() -> {
                pendingText = text.trim();
                ensureTts();
                flush();
            });
        }
        call.resolve();
    }

    private void ensureTts() {
        if (tts != null) return;
        tts = new TextToSpeech(getContext(), status -> {
            if (status == TextToSpeech.SUCCESS && tts != null) {
                ready = true;
                tts.setLanguage(new Locale("tr", "TR"));
                if (getActivity() != null) {
                    getActivity().runOnUiThread(this::flush);
                } else {
                    flush();
                }
            }
        });
    }

    private void flush() {
        if (!ready || tts == null || pendingText == null) return;
        String text = pendingText;
        pendingText = null;
        tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "mgt-voice-" + System.currentTimeMillis());
    }

    @Override
    protected void handleOnDestroy() {
        if (tts != null) {
            tts.stop();
            tts.shutdown();
            tts = null;
        }
        ready = false;
        pendingText = null;
        super.handleOnDestroy();
    }
}
