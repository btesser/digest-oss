package org.digestjournal.mobile;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebStorage;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import com.google.zxing.integration.android.IntentIntegrator;
import org.json.JSONObject;

import java.net.URI;
import java.util.Collections;

public final class MainActivity extends Activity {
    static final int GREEN = 0xff365b49;
    static final int PAPER = 0xfff7f6f2;
    private static final int PERMISSION = 27;
    private FrameLayout frame;
    private WebView web;
    private JournalFiles files;
    private URI server;
    private String shortcut;
    private boolean ready;
    private boolean scanning;
    private final CookieManager cookies = CookieManager.getInstance();

    @Override public void onCreate(Bundle savedState) {
        super.onCreate(savedState);
        if (Build.VERSION.SDK_INT >= 33) setRecentsScreenshotEnabled(false);
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        frame = new FrameLayout(this);
        frame.setBackgroundColor(PAPER);
        setContentView(frame);
        ViewCompat.setOnApplyWindowInsetsListener(frame, (v, insets) -> {
            var safe = insets.getInsets(WindowInsetsCompat.Type.systemBars()
                    | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            v.setPadding(safe.left, safe.top, safe.right, safe.bottom);
            return insets;
        });
        files = new JournalFiles(this);
        shortcut = action(getIntent());
        String saved = getPreferences(MODE_PRIVATE).getString("server", "");
        if (saved.isEmpty()) welcome("");
        else { server = URI.create(saved); openJournal(); }
    }

    private String action(Intent intent) {
        String value = intent.getAction();
        if (value == null || !value.matches("org\\.digestjournal\\.mobile\\.(meal|stool|symptom|routine)")) return null;
        return value.substring(value.lastIndexOf('.') + 1);
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        shortcut = action(intent);
        openShortcut();
    }

    private void openShortcut() {
        if (web == null || !ready || shortcut == null) return;
        if (web.getUrl().split("#")[0].equals(server.toString()))
            web.evaluateJavascript("location.hash = '" + shortcut + "'", null);
        else web.loadUrl(server + "#" + shortcut);
        shortcut = null;
    }

    private int dp(int value) { return Math.round(getResources().getDisplayMetrics().density * value); }

    private LinearLayout page() {
        frame.removeAllViews();
        ScrollView scroll = new ScrollView(this);
        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(dp(26), dp(34), dp(26), dp(32));
        scroll.addView(content);
        frame.addView(scroll);
        return content;
    }

    private TextView label(LinearLayout parent, String text, int size, boolean title) {
        TextView view = new TextView(this);
        view.setText(text);
        view.setTextSize(size);
        view.setTextColor(GREEN);
        view.setLineSpacing(dp(3), 1);
        if (title) view.setTypeface(Typeface.SERIF);
        view.setPadding(0, 0, 0, dp(18));
        parent.addView(view);
        return view;
    }

    private void button(LinearLayout content, String title, boolean primary, Runnable onTap) {
        Button button = new Button(this);
        button.setText(title);
        button.setAllCaps(false);
        button.setTextSize(16);
        button.setTextColor(primary ? Color.WHITE : GREEN);
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(primary ? GREEN : 0xffe5ecdf);
        shape.setCornerRadius(dp(16));
        button.setBackground(shape);
        button.setOnClickListener(v -> onTap.run());
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1,dp(54));
        params.bottomMargin = dp(14);
        content.addView(button, params);
    }

    private void welcome(String error) {
        LinearLayout content = page();
        LinearLayout brand = new LinearLayout(this);
        brand.setGravity(Gravity.CENTER_VERTICAL);
        ImageView leaf = new ImageView(this);
        leaf.setImageResource(R.drawable.leaf);
        brand.addView(leaf, dp(42), dp(42));
        TextView title = label(brand, "digest.", 34, true);
        title.setTypeface(Typeface.SERIF, Typeface.BOLD);
        title.setPadding(dp(8), 0, 0, 0);
        brand.setPadding(0,0,0,dp(50));
        content.addView(brand);
        label(content, "Connect your journal", 32, true);
        label(content, "On your computer, open Digest, go to Connections and choose Pair a phone. Scan the code here within five minutes.", 17, false);
        if (!error.isEmpty()) label(content, error, 15, false).setTextColor(0xff9f4326);
        button(content, "Scan pairing code", true, () -> requestCamera(true));
        button(content, "Paste pairing link", false, this::paste);
        label(content, "Only connect to a server you recognize.", 14, false);
    }

    private void paste() {
        EditText link = new EditText(this);
        link.setHint("Paste the full link");
        link.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        link.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        new AlertDialog.Builder(this).setTitle("Pairing link").setView(link)
                .setPositiveButton("Continue", (dialog, which) -> confirm(link.getText().toString()))
                .setNegativeButton("Cancel", null).show();
    }

    private void confirm(String link) {
        try {
            Invitation invitation = new Invitation(link);
            new AlertDialog.Builder(this).setTitle("Connect to server?")
                    .setMessage(invitation.server.toString())
                    .setPositiveButton("Connect", (dialog, index) -> pair(invitation))
                    .setNegativeButton("Cancel", null).show();
        } catch (IllegalArgumentException e) { welcome("Use the full HTTPS pairing link from Digest."); }
    }

    private void pair(Invitation invitation) {
        LinearLayout content = page();
        label(content, "Connecting…", 30, true);
        content.addView(new ProgressBar(this));
        new Thread(() -> {
            try {
                String cookie = invitation.redeem();
                runOnUiThread(() -> {
                    if (isDestroyed()) return;
                    if (cookie == null) { welcome("Request a fresh pairing code and try again."); return; }
                    cookies.setCookie(invitation.server.toString(), cookie, ok -> {
                        if (!ok) { welcome("Couldn’t save the session. Try pairing again."); return; }
                        cookies.flush();
                        server = invitation.server;
                        getPreferences(MODE_PRIVATE).edit().putString("server", server.toString()).apply();
                        openJournal();
                    });
                });
            } catch (Exception e) {
                runOnUiThread(() -> welcome("Couldn’t reach Digest. Check HTTPS and your network or VPN."));
            }
        }).start();
    }

    boolean trusted(String address) {
        try {
            URI uri = URI.create(address).normalize();
            return "https".equals(uri.getScheme()) && server.getRawAuthority().equals(uri.getRawAuthority())
                    && uri.getRawPath().startsWith(server.getRawPath());
        } catch (Exception e) { return false; }
    }

    private void openJournal() {
        frame.removeAllViews();
        ready = false;
        web = new WebView(this);
        web.setBackgroundColor(PAPER);
        frame.addView(web);
        ProgressBar loading = new ProgressBar(this);
        frame.addView(loading,new FrameLayout.LayoutParams(dp(44),dp(44),Gravity.CENTER));
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setUserAgentString(settings.getUserAgentString() + " DigestMobile/1");
        cookies.setAcceptThirdPartyCookies(web, false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (trusted(url.toString())) return false;
                if (request.hasGesture() && "https".equals(url.getScheme())) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, url)); }
                    catch (Exception e) { message("No browser available."); }
                }
                return true;
            }
            @Override public void onPageFinished(WebView view, String url) {
                if (view != web || !trusted(url)) return;
                loading.setVisibility(View.GONE);
                ready = true;
                openShortcut();
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
                if (view == web && req.isForMainFrame()) offline(false);
            }
            @Override public void onReceivedHttpError(WebView view, WebResourceRequest req, WebResourceResponse res) {
                if (view == web && req.isForMainFrame()) offline(res.getStatusCode() == 401);
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (!trusted(view.getUrl())) return false;
                files.choose(callback, params);
                return true;
            }
        });
        web.setDownloadListener((url, agent, disposition, mime, length) -> {
            if (trusted(url)) files.download(url, cookies.getCookie(url));
        });
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(web,"DigestCSV",
                    Collections.singleton("https://" + server.getRawAuthority()),
                    (view, message, origin, main, reply) -> {
                        if (!main || !trusted(view.getUrl())) return;
                        try {
                            JSONObject data = new JSONObject(message.getData());
                            files.saveCSV(data.getString("name"),data.getString("csv"));
                        } catch (Exception e) { message("Couldn’t prepare CSV."); }
                    });
        }
        web.loadUrl(server.toString());
    }

    private void offline(boolean expired) {
        disposeJournal();
        LinearLayout content = page();
        label(content, expired ? "Pair again" : "Journal unavailable", 30, true);
        label(content, expired ? "This phone needs a fresh pairing code."
                : "Check your connection or VPN, then try again.", 17, false);
        label(content,server.toString(),15,false);
        button(content,"Try again",true,this::openJournal);
        button(content,"Forget this server",false,()-> new AlertDialog.Builder(this)
                .setTitle("Remove local access?")
                .setMessage("If you’re offline, revoke this phone under Connections on your computer.")
                .setNegativeButton("Cancel",null)
                .setPositiveButton("Forget",(dialog,item)->{
                    getPreferences(MODE_PRIVATE).edit().remove("server").apply();
                    WebStorage.getInstance().deleteAllData();
                    cookies.removeAllCookies(ok -> { cookies.flush(); welcome(""); });
                }).show());
    }

    void requestCamera(boolean scan) {
        scanning = scan;
        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) startCamera();
        else requestPermissions(new String[]{Manifest.permission.CAMERA}, PERMISSION);
    }
    @Override public void onRequestPermissionsResult(int request, String[] names, int[] results) {
        super.onRequestPermissionsResult(request, names, results);
        if (request != PERMISSION) return;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) startCamera();
        else { files.cancel(); message("Camera access denied. Choose an image or paste a link instead."); }
    }
    private void startCamera() {
        if (scanning) new IntentIntegrator(this).setDesiredBarcodeFormats(IntentIntegrator.QR_CODE)
                .setPrompt("Scan the code in Digest").setBeepEnabled(false).setOrientationLocked(false).initiateScan();
        else files.capture();
    }
    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        var scan = IntentIntegrator.parseActivityResult(request, result, data);
        if (scan != null) {
            if (scan.getContents() != null) confirm(scan.getContents());
        } else files.result(request, result, data);
    }

    void message(String value) { Toast.makeText(this, value, Toast.LENGTH_LONG).show(); }

    @Override public void onBackPressed() {
        if (web == null) { super.onBackPressed(); return; }
        web.evaluateJavascript("""
            (() => {
              const modal = document.querySelector('[role=dialog]');
              if (!modal) return false;
              const close = modal.querySelector('button[aria-label^=Close]');
              if (close) close.click();
              else document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
              return true;
            })()
            """, result -> {
                if ("true".equals(result)) return;
                if (web != null && web.canGoBack()) web.goBack();
                else moveTaskToBack(true);
            });
    }
    private void disposeJournal() {
        if (web == null) return;
        WebView old = web;
        web = null;
        frame.removeView(old);
        old.stopLoading();
        old.clearCache(true);
        old.destroy();
    }
    @Override protected void onDestroy() {
        files.cancel();
        disposeJournal();
        super.onDestroy();
    }
}
