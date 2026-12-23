package com.mgtakip.app;

import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.webkit.WebView;
import android.widget.Toast;

import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

import org.json.JSONObject;

public class MainActivity extends BridgeActivity {

    private static MainActivity instance;
    private long lastBackPress = 0L;
    private boolean pageLoaded = false;
    private String pendingWidgetVin = null;
    private String pendingWidgetCommand = null;
    private String pendingVoiceText = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(MgtBillingPlugin.class);
        registerPlugin(MgtExternalPlugin.class);
        registerPlugin(MgtLocalDbPlugin.class);
        registerPlugin(MgtSecureStorePlugin.class);
        registerPlugin(MgtBackgroundPlugin.class);
        registerPlugin(MgtIntegrityPlugin.class);
        registerPlugin(MgtWidgetPlugin.class);
        registerPlugin(MgtVoicePlugin.class);
        super.onCreate(savedInstanceState);
        instance = this;
        captureWidgetIntent(getIntent());
        captureVoiceIntent(getIntent());
        EdgeToEdge.enable(this);
        configureWindowAndWebView();

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                handleBackNavigation();
            }
        });

        if (getBridge() != null) {
            getBridge().addWebViewListener(new WebViewListener() {
                @Override
                public void onPageLoaded(WebView webView) {
                    // Remove Android's bluish tap highlight like a native app.
                    webView.evaluateJavascript(
                            "(function(){var s=document.getElementById('mgt-native-style')||document.createElement('style');"
                                    + "s.id='mgt-native-style';s.textContent='*{-webkit-tap-highlight-color:transparent !important;}';"
                                    + "document.documentElement.appendChild(s);})()",
                            null);
                    MainActivity.this.pageLoaded = true;
                    MainActivity.this.dispatchPendingWidgetCommand();
                    MainActivity.this.dispatchPendingVoiceCommand();
                }
            });
        }
    }

    @Override
    public void onDestroy() {
        if (instance == this) instance = null;
        stopService(new Intent(this, MgtPollService.class));
        super.onDestroy();
    }

    public static boolean isAlive() {
        return instance != null;
    }

    @Override
    public void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        captureWidgetIntent(intent);
        captureVoiceIntent(intent);
        dispatchPendingWidgetCommand();
        dispatchPendingVoiceCommand();
    }

    private void captureVoiceIntent(Intent intent) {
        if (intent == null) return;
        String text = intent.getStringExtra("mgt_voice_command");
        if (text == null || text.trim().isEmpty()) text = intent.getStringExtra("feature");
        if (text == null || text.trim().isEmpty()) text = intent.getStringExtra("command");
        Uri data = intent.getData();
        if ((text == null || text.trim().isEmpty()) && data != null) {
            text = data.getQueryParameter("command");
            if ((text == null || text.trim().isEmpty()) && data.getPath() != null
                    && data.getPath().length() > 1) {
                text = data.getPath().substring(1);
            }
        }
        if (text != null && !text.trim().isEmpty()) {
            pendingVoiceText = text.trim();
            intent.removeExtra("mgt_voice_command");
            intent.removeExtra("feature");
            intent.removeExtra("command");
        }
    }

    private void dispatchPendingVoiceCommand() {
        if (!pageLoaded || pendingVoiceText == null) return;
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView == null) return;
        String text = pendingVoiceText;
        pendingVoiceText = null;
        String script = "(function(){var t=" + JSONObject.quote(text) + ";"
                + "if(window.mgtVoiceCommand){window.mgtVoiceCommand(t);}"
                + "else{window.__mgtPendingVoice=t;}})()";
        webView.post(() -> {
            if (instance == null || instance.getBridge() == null || instance.getBridge().getWebView() == null) {
                return;
            }
            instance.getBridge().getWebView().evaluateJavascript(script, null);
        });
    }

    private void captureWidgetIntent(Intent intent) {
        if (intent == null) return;
        String vin = intent.getStringExtra("mgt_widget_vin");
        String command = intent.getStringExtra("mgt_widget_command");
        if (vin != null && command != null) {
            pendingWidgetVin = vin;
            pendingWidgetCommand = command;
            intent.removeExtra("mgt_widget_vin");
            intent.removeExtra("mgt_widget_command");
        }
    }

    private void dispatchPendingWidgetCommand() {
        if (!pageLoaded || pendingWidgetVin == null || pendingWidgetCommand == null) return;
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView == null) return;
        String vin = pendingWidgetVin;
        String command = pendingWidgetCommand;
        pendingWidgetVin = null;
        pendingWidgetCommand = null;
        String script = "window.mgtWidgetCommand && window.mgtWidgetCommand("
                + JSONObject.quote(vin) + "," + JSONObject.quote(command) + ")";
        webView.post(() -> {
            if (instance == null || instance.getBridge() == null || instance.getBridge().getWebView() == null) {
                return;
            }
            instance.getBridge().getWebView().evaluateJavascript(script, null);
        });
    }

    /** Runs a widget quick action in the live WebView when the app process is already alive. */
    public static boolean runWidgetCommand(String vin, String command) {
        MainActivity activity = instance;
        if (activity == null || !activity.pageLoaded || activity.getBridge() == null
                || activity.getBridge().getWebView() == null) {
            return false;
        }
        String script = "window.mgtWidgetCommand && window.mgtWidgetCommand("
                + JSONObject.quote(vin) + "," + JSONObject.quote(command) + ")";
        activity.getBridge().getWebView().post(() -> {
            if (instance == null || instance.getBridge() == null || instance.getBridge().getWebView() == null) {
                return;
            }
            instance.getBridge().getWebView().evaluateJavascript(script, null);
        });
        return true;
    }

    /** Called by the foreground polling service; evaluates a JS tick in the active WebView. */
    public static void runBackgroundSync() {
        MainActivity activity = instance;
        if (activity == null || activity.getBridge() == null || activity.getBridge().getWebView() == null) {
            Log.d("MgtPoll", "sync skipped: no webview");
            return;
        }
        Log.d("MgtPoll", "sync evaluate");
        activity.getBridge().getWebView().post(() -> {
            if (instance == null || instance.getBridge() == null || instance.getBridge().getWebView() == null) {
                return;
            }
            instance.getBridge().getWebView().evaluateJavascript(
                "window.mgtBackgroundTick && window.mgtBackgroundTick()",
                null
            );
        });
    }

    private void configureWindowAndWebView() {
        getWindow().setStatusBarColor(Color.parseColor("#070A0F"));
        getWindow().setNavigationBarColor(Color.parseColor("#070A0F"));
        WindowInsetsControllerCompat controller =
                new WindowInsetsControllerCompat(getWindow(), getWindow().getDecorView());
        controller.setAppearanceLightStatusBars(false);
        controller.setAppearanceLightNavigationBars(false);

        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) {
            webView.setBackgroundColor(Color.parseColor("#070A0F"));
            webView.setVerticalScrollBarEnabled(false);
            webView.setHorizontalScrollBarEnabled(false);
            webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
            webView.setHapticFeedbackEnabled(false);
            webView.getSettings().setBuiltInZoomControls(false);
            webView.getSettings().setDisplayZoomControls(false);
            webView.getSettings().setSupportZoom(false);
        }
    }

    private void handleBackNavigation() {
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView == null) {
            handleExitBack();
            return;
        }
        // Let the web app handle semantic back navigation (subpage -> menu/home).
        // Never walk WebView history here: vehicle switches and filter changes
        // must not be undone by the hardware back button.
        webView.evaluateJavascript(
                "(function(){try{return !!(window.mgtHandleBack&&window.mgtHandleBack());}catch(e){return false;}})()",
                value -> {
                    if ("true".equals(value)) {
                        lastBackPress = 0L;
                        return;
                    }
                    handleExitBack();
                });
    }

    private void handleExitBack() {
        long now = System.currentTimeMillis();
        if (now - lastBackPress < 2000L) {
            finish();
            return;
        }
        lastBackPress = now;
        Toast.makeText(this, "Çıkmak için tekrar geri basın", Toast.LENGTH_SHORT).show();
    }
}
