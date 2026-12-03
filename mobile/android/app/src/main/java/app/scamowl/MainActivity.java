package app.scamowl;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

/**
 * ScamOwl's main screen: the ScamOwl app (scamowl.app) plus the phone's own protection.
 * Text shared to ScamOwl (Share → ScamOwl) or a tapped scam-call notification opens "Check something".
 */
public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ScamOwlProtectPlugin.class);
        super.onCreate(savedInstanceState);
        openCheck(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        openCheck(intent);
    }

    @Override
    public void onResume() {
        super.onResume();
        ScamNumbers.refreshSoon(this);
    }

    private void openCheck(Intent intent) {
        if (intent == null) return;
        String text = null;
        if (Intent.ACTION_SEND.equals(intent.getAction())) text = intent.getStringExtra(Intent.EXTRA_TEXT);
        if (text == null) text = intent.getStringExtra("check");
        if (text == null || text.trim().isEmpty()) return;
        final String url = "https://scamowl.app/?check=" + Uri.encode(text.trim().substring(0, Math.min(5000, text.trim().length())));
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().post(() -> getBridge().getWebView().loadUrl(url));
        }
    }
}
