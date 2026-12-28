package com.feq1007.milopet;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.util.DisplayMetrics;
import android.util.Log;
import android.view.ContextThemeWrapper;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.core.app.NotificationCompat;
import androidx.webkit.WebViewAssetLoader;

/** Foreground service that hosts the transparent WebView floating over other apps. */
public class PetOverlayService extends Service {
    static final String ACTION_START = "com.feq1007.milopet.START";
    static final String ACTION_STOP = "com.feq1007.milopet.STOP";
    static final String ACTION_SYNC = "com.feq1007.milopet.SYNC";
    static final String ACTION_TOGGLE_WALK = "com.feq1007.milopet.TOGGLE_WALK";
    static final String ACTION_TOGGLE_PASSTHROUGH = "com.feq1007.milopet.TOGGLE_PASSTHROUGH";
    static final String ACTION_PLAY = "com.feq1007.milopet.PLAY";
    static final String EXTRA_ACTION = "action";

    private static final String CHANNEL_ID = "milo_pet_overlay";
    private static final int NOTIFICATION_ID = 1001;
    // Same 640:380 aspect as the desktop pet, at half dp so it fits a phone screen.
    private static final float BASE_W_DP = 320f;
    private static final float BASE_H_DP = 190f;

    static boolean running = false;

    private WindowManager wm;
    private WindowManager.LayoutParams params;
    private WebView webView;
    private boolean dragging = false;
    private int recreateCount = 0;
    private BubbleView bubbleView;
    private WindowManager.LayoutParams bubbleParams;
    private final Runnable hideBubbleTask = () -> hideBubble();
    private final Handler ui = new Handler(Looper.getMainLooper());

    @Override
    public void onCreate() {
        super.onCreate();
        running = true;
        wm = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
        createNotificationChannel();
        try {
            if (Build.VERSION.SDK_INT >= 34) {
                startForeground(NOTIFICATION_ID, buildNotification(),
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            } else {
                startForeground(NOTIFICATION_ID, buildNotification());
            }
        } catch (Exception e) {
            Log.e("MiloPet", "startForeground failed", e);
            Toast.makeText(this, "前台服务启动失败：" + e.getMessage(), Toast.LENGTH_LONG).show();
        }
        try {
            createOverlay();
        } catch (Exception e) {
            Log.e("MiloPet", "createOverlay failed", e);
            Toast.makeText(this, "悬浮窗创建失败：" + e.getMessage(), Toast.LENGTH_LONG).show();
            stopSelf();
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null) {
            String action = intent.getAction();
            if (ACTION_STOP.equals(action)) {
                stopSelf();
                return START_NOT_STICKY;
            } else if (ACTION_TOGGLE_WALK.equals(action)) {
                PetSettings.putBoolean(this, PetSettings.KEY_WALKING, !PetSettings.walking(this));
                syncToPage();
                ((NotificationManager) getSystemService(NOTIFICATION_SERVICE))
                        .notify(NOTIFICATION_ID, buildNotification());
            } else if (ACTION_TOGGLE_PASSTHROUGH.equals(action)) {
                PetSettings.putBoolean(this, PetSettings.KEY_PASSTHROUGH,
                        !PetSettings.passthrough(this));
                applyTouchMode();
                ((NotificationManager) getSystemService(NOTIFICATION_SERVICE))
                        .notify(NOTIFICATION_ID, buildNotification());
            } else if (ACTION_PLAY.equals(action)) {
                String id = intent.getStringExtra(EXTRA_ACTION);
                if (id != null) dispatch("play-action", "\"" + id + "\"");
            } else if (ACTION_SYNC.equals(action)) {
                applySize(true);
                applyTouchMode();
                syncToPage();
            }
        }
        return START_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onDestroy() {
        running = false;
        if (bubbleView != null && wm != null) {
            try { wm.removeView(bubbleView); } catch (Exception ignored) {}
            bubbleView = null;
        }
        if (webView != null && wm != null) {
            try { wm.removeView(webView); } catch (Exception ignored) {}
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private static PendingIntent serviceIntent(Context c, String action) {
        Intent i = new Intent(c, PetOverlayService.class).setAction(action);
        return PendingIntent.getService(c, action.hashCode(), i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "Milo 悬浮宠物",
                    NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("保持 Milo 悬浮窗运行");
            ch.setShowBadge(false);
            ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).createNotificationChannel(ch);
        }
    }

    private Notification buildNotification() {
        Intent main = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        PendingIntent open = PendingIntent.getActivity(this, 1, main,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        NotificationCompat.Builder b = new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_pet)
                .setContentTitle("Milo 悬浮宠物")
                .setContentText(PetSettings.walking(this) ? "正在散步 · 点按小猫互动" : "点按小猫互动")
                .setContentIntent(open)
                .setOngoing(true)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setCategory(NotificationCompat.CATEGORY_SERVICE);
        b.addAction(R.drawable.ic_stat_pet, "设置", open);
        b.addAction(R.drawable.ic_stat_pet, PetSettings.walking(this) ? "停散步" : "去散步",
                serviceIntent(this, ACTION_TOGGLE_WALK));
        b.addAction(R.drawable.ic_stat_pet, PetSettings.passthrough(this) ? "恢复触摸" : "触摸穿透",
                serviceIntent(this, ACTION_TOGGLE_PASSTHROUGH));
        b.addAction(R.drawable.ic_stat_pet, "关闭", serviceIntent(this, ACTION_STOP));
        return b.build();
    }

    private void createOverlay() {
        DisplayMetrics dm = getResources().getDisplayMetrics();
        float scale = PetSettings.scale(this);
        int w = Math.round(BASE_W_DP * scale * dm.density);
        int h = Math.round(BASE_H_DP * scale * dm.density);

        params = new WindowManager.LayoutParams(
                w, h,
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                        ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                        : WindowManager.LayoutParams.TYPE_PHONE,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
                        | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                PixelFormat.TRANSLUCENT);
        params.gravity = Gravity.TOP | Gravity.START;
        params.windowAnimations = 0;

        SharedPos pos = savedPosition(dm, w, h);
        params.x = pos.x;
        params.y = pos.y;

        webView = new WebView(new ContextThemeWrapper(getApplicationContext(), R.style.Theme_MiloPet));
        webView.setBackgroundColor(Color.TRANSPARENT);
        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setSupportMultipleWindows(false);
        ws.setAllowFileAccess(false);
        ws.setAllowContentAccess(false);
        ws.setCacheMode(WebSettings.LOAD_NO_CACHE);
        ws.setUserAgentString(ws.getUserAgentString() + " MiloPet/1.0");

        WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public android.webkit.WebResourceResponse shouldInterceptRequest(WebView v,
                                                                            WebResourceRequest request) {
                return loader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail detail) {
                Log.w("MiloPet", "WebView renderer gone, recreating overlay");
                ui.post(PetOverlayService.this::recreateOverlay);
                return true;
            }
        });
        webView.addJavascriptInterface(new PetBridge(), "AndroidPet");
        wm.addView(webView, params);
        applyTouchMode();
        webView.loadUrl("https://appassets.androidplatform.net/assets/pet-mobile.html");
    }

    private void recreateOverlay() {
        if (webView == null || recreateCount >= 3) return;
        recreateCount++;
        try { wm.removeView(webView); } catch (Exception ignored) {}
        webView.destroy();
        webView = null;
        try { createOverlay(); } catch (Exception e) { Log.e("MiloPet", "recreate failed", e); }
    }

    private static final class SharedPos {
        final int x, y;
        SharedPos(int x, int y) { this.x = x; this.y = y; }
    }

    private SharedPos savedPosition(DisplayMetrics dm, int w, int h) {
        android.content.SharedPreferences p = PetSettings.prefs(this);
        if (p.contains(PetSettings.KEY_X) && p.contains(PetSettings.KEY_Y)) {
            return new SharedPos(clamp(p.getInt(PetSettings.KEY_X, 0), dm.widthPixels - w),
                    clamp(p.getInt(PetSettings.KEY_Y, 0), dm.heightPixels - h));
        }
        return new SharedPos(dm.widthPixels - w - Math.round(12 * dm.density),
                dm.heightPixels - h - Math.round(48 * dm.density));
    }

    private static int clamp(int v, int max) {
        return Math.max(0, Math.min(Math.max(0, max), v));
    }

    private void applySize(boolean keepCenter) {
        if (webView == null || params == null) return;
        DisplayMetrics dm = getResources().getDisplayMetrics();
        int oldW = params.width, oldH = params.height;
        int w = Math.round(BASE_W_DP * PetSettings.scale(this) * dm.density);
        int h = Math.round(BASE_H_DP * PetSettings.scale(this) * dm.density);
        if (keepCenter) {
            params.x += (oldW - w) / 2;
            params.y += (oldH - h);
        }
        params.width = w;
        params.height = h;
        params.x = clamp(params.x, dm.widthPixels - w);
        params.y = clamp(params.y, dm.heightPixels - h);
        wm.updateViewLayout(webView, params);
        positionBubble();
    }

    private void showBubble(String text) {
        if (text == null || text.isEmpty() || !PetSettings.bubbles(this)) return;
        ui.post(() -> {
            try {
                if (bubbleView == null) {
                    bubbleView = new BubbleView(this);
                    bubbleParams = new WindowManager.LayoutParams(
                            WindowManager.LayoutParams.WRAP_CONTENT,
                            WindowManager.LayoutParams.WRAP_CONTENT,
                            Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                                    ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                                    : WindowManager.LayoutParams.TYPE_PHONE,
                            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                                    | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
                                    | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                            PixelFormat.TRANSLUCENT);
                    bubbleParams.gravity = Gravity.TOP | Gravity.START;
                    bubbleView.setVisibility(View.GONE);
                    wm.addView(bubbleView, bubbleParams);
                }
                bubbleView.setText(text);
                bubbleView.setVisibility(View.VISIBLE);
                ui.post(this::positionBubble);
                ui.removeCallbacks(hideBubbleTask);
                ui.postDelayed(hideBubbleTask, 2600);
            } catch (Exception e) {
                Log.w("MiloPet", "bubble show failed", e);
            }
        });
    }

    private void hideBubble() {
        ui.removeCallbacks(hideBubbleTask);
        ui.post(() -> {
            if (bubbleView != null) bubbleView.setVisibility(View.GONE);
        });
    }

    private void positionBubble() {
        if (bubbleView == null || bubbleParams == null || params == null) return;
        DisplayMetrics dm = getResources().getDisplayMetrics();
        int bubbleW = bubbleView.getMeasuredWidth() > 0
                ? bubbleView.getMeasuredWidth() : Math.round(180 * dm.density);
        int overlap = Math.round(10 * dm.density);
        int margin = Math.round(6 * dm.density);
        boolean arrowLeft = true;
        int x = params.x + params.width - overlap;
        if (x + bubbleW > dm.widthPixels - margin) {
            arrowLeft = false;
            x = params.x - bubbleW + overlap;
            if (x < margin) x = Math.max(margin, dm.widthPixels - bubbleW - margin);
        }
        bubbleView.setArrowLeft(arrowLeft);
        bubbleParams.x = x;
        bubbleParams.y = Math.max(0, params.y + Math.round(18 * dm.density));
        try { wm.updateViewLayout(bubbleView, bubbleParams); } catch (Exception ignored) {}
    }

    private void applyTouchMode() {
        if (webView == null || params == null) return;
        int flags = WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
                | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS;
        if (PetSettings.passthrough(this)) flags |= WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE;
        params.flags = flags;
        wm.updateViewLayout(webView, params);
    }

    private void dispatch(String channel, String jsonArg) {
        if (webView == null) return;
        final String js = "window.__miloDispatch && window.__miloDispatch('" + channel + "', "
                + jsonArg + ")";
        ui.post(() -> webView.evaluateJavascript(js, null));
    }

    private void syncToPage() {
        dispatch("set-walk", String.valueOf(PetSettings.walking(this)));
        dispatch("set-bubbles", String.valueOf(PetSettings.bubbles(this)));
    }

    private class PetBridge {
        @JavascriptInterface
        public String getSettings() {
            return PetSettings.toJson(PetOverlayService.this);
        }

        @JavascriptInterface
        public void ready() {
            syncToPage();
        }

        @JavascriptInterface
        public void setWalking(final boolean on) {
            ui.post(() -> {
                PetSettings.putBoolean(PetOverlayService.this, PetSettings.KEY_WALKING, on);
                ((NotificationManager) getSystemService(NOTIFICATION_SERVICE))
                        .notify(NOTIFICATION_ID, buildNotification());
            });
        }

        @JavascriptInterface
        public void setBubbles(final boolean on) {
            ui.post(() -> {
                PetSettings.putBoolean(PetOverlayService.this, PetSettings.KEY_BUBBLES, on);
                if (!on) hideBubble();
            });
        }

        @JavascriptInterface
        public void showBubble(final String text) {
            showBubble(text);
        }

        @JavascriptInterface
        public void hideBubble() {
            hideBubble();
        }

        @JavascriptInterface
        public void dragStart() {
            ui.post(() -> dragging = true);
        }

        @JavascriptInterface
        public void dragEnd() {
            ui.post(() -> {
                dragging = false;
                if (params != null) {
                    PetSettings.putInt(PetOverlayService.this, PetSettings.KEY_X, params.x);
                    PetSettings.putInt(PetOverlayService.this, PetSettings.KEY_Y, params.y);
                }
                positionBubble();
            });
        }

        @JavascriptInterface
        public void moveBy(final float dxDp, final float dyDp) {
            ui.post(() -> {
                if (!dragging || webView == null || params == null) return;
                DisplayMetrics dm = getResources().getDisplayMetrics();
                params.x = clamp(params.x + Math.round(dxDp * dm.density), dm.widthPixels - params.width);
                params.y = clamp(params.y + Math.round(dyDp * dm.density), dm.heightPixels - params.height);
                wm.updateViewLayout(webView, params);
                positionBubble();
            });
        }

        @JavascriptInterface
        public void log(final String message) {
            android.util.Log.d("MiloPet", message);
        }
    }
}
