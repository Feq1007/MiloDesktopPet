package com.feq1007.milopet;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Gravity;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Switch;
import android.widget.TextView;
import android.widget.Toast;

/** Control panel for the floating pet: overlay permission, scale, walk, actions. */
public class MainActivity extends Activity {
    private static final int REQ_OVERLAY = 101;
    private static final int REQ_NOTIFICATION = 102;

    private TextView statusText;
    private Button startButton;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(20), dp(20), dp(20), dp(24));
        root.setBackgroundColor(0xFFF8F3EC);

        TextView title = new TextView(this);
        title.setText("Milo 悬浮宠物");
        title.setTextSize(24);
        title.setTextColor(0xFF2B3442);
        title.setGravity(Gravity.CENTER);
        title.setPadding(0, dp(6), 0, dp(6));
        root.addView(title);

        TextView desc = new TextView(this);
        desc.setText("银虎斑礼服猫 · 3D 桌面宠物\n点按小猫不同部位触发互动，长按拖动可换位置");
        desc.setTextSize(13);
        desc.setTextColor(0xFF6B6255);
        desc.setGravity(Gravity.CENTER);
        desc.setPadding(0, 0, 0, dp(16));
        root.addView(desc);

        statusText = new TextView(this);
        statusText.setTextSize(13);
        statusText.setTextColor(0xFF3B4658);
        statusText.setPadding(dp(12), dp(10), dp(12), dp(10));
        statusText.setBackgroundColor(0xFFEFE7DC);
        root.addView(statusText, fullWidth());

        Button permButton = button("开启 / 检查悬浮窗权限", v -> {
            if (!Settings.canDrawOverlays(this)) {
                Intent i = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                        Uri.parse("package:" + getPackageName()));
                startActivityForResult(i, REQ_OVERLAY);
            } else {
                Toast.makeText(this, "悬浮窗权限已开启", Toast.LENGTH_SHORT).show();
                refreshStatus();
            }
        });
        root.addView(permButton, fullWidth());

        startButton = button("启动 Milo", v -> {
            if (!Settings.canDrawOverlays(this)) {
                Toast.makeText(this, "请先开启悬浮窗权限", Toast.LENGTH_SHORT).show();
                return;
            }
            if (PetOverlayService.running) {
                stopService(new Intent(this, PetOverlayService.class));
                Toast.makeText(this, "已关闭悬浮窗", Toast.LENGTH_SHORT).show();
            } else {
                startPet();
                moveTaskToBack(true);
            }
            refreshStatus();
        });
        root.addView(startButton, fullWidth());

        root.addView(section("体型"));
        LinearLayout scales = row();
        float[] values = {0.4f, 0.8f, 1.0f, 1.25f};
        String[] labels = {"迷你 40%", "小 80%", "标准 100%", "大 125%"};
        for (int i = 0; i < values.length; i++) {
            final float value = values[i];
            scales.addView(button(labels[i], v -> {
                PetSettings.putFloat(this, PetSettings.KEY_SCALE, value);
                PetSettings.clearPosition(this);
                sync();
            }), 1);
        }
        root.addView(scales, fullWidth());

        root.addView(section("行为"));
        Switch walk = new Switch(this);
        walk.setText("桌面散步");
        walk.setChecked(PetSettings.walking(this));
        walk.setOnCheckedChangeListener((v, on) -> {
            PetSettings.putBoolean(this, PetSettings.KEY_WALKING, on);
            sync();
        });
        root.addView(walk, fullWidth());

        Switch bubbles = new Switch(this);
        bubbles.setText("显示气泡台词");
        bubbles.setChecked(PetSettings.bubbles(this));
        bubbles.setOnCheckedChangeListener((v, on) -> {
            PetSettings.putBoolean(this, PetSettings.KEY_BUBBLES, on);
            sync();
        });
        root.addView(bubbles, fullWidth());

        Switch pass = new Switch(this);
        pass.setText("触摸穿透（仅通知栏可恢复）");
        pass.setChecked(PetSettings.passthrough(this));
        pass.setOnCheckedChangeListener((v, on) -> {
            PetSettings.putBoolean(this, PetSettings.KEY_PASSTHROUGH, on);
            sync();
        });
        root.addView(pass, fullWidth());

        root.addView(section("做个动作"));
        LinearLayout actions1 = row();
        actions1.addView(button("击掌", v -> play("HighFive")), 1);
        actions1.addView(button("挥手", v -> play("Wave")), 1);
        actions1.addView(button("跳舞", v -> play("Dance")), 1);
        root.addView(actions1, fullWidth());
        LinearLayout actions2 = row();
        actions2.addView(button("欢呼", v -> play("Cheer")), 1);
        actions2.addView(button("伸懒腰", v -> play("Stretch")), 1);
        actions2.addView(button("鞠躬", v -> play("Bow")), 1);
        root.addView(actions2, fullWidth());

        root.addView(button("回到默认位置", v -> {
            PetSettings.clearPosition(this);
            sync();
        }), fullWidth());

        root.addView(button("查看崩溃日志", v -> showCrashLog()), fullWidth());

        TextView tip = new TextView(this);
        tip.setText("提示：下拉通知栏可快速开关散步、设置触摸穿透或关闭宠物。\n"
                + "触摸穿透开启后，悬浮窗不再接收点击，请用通知栏「恢复触摸」切回。");
        tip.setTextSize(12);
        tip.setTextColor(0xFF8C8173);
        tip.setPadding(0, dp(16), 0, 0);
        root.addView(tip);

        ScrollView scroll = new ScrollView(this);
        scroll.addView(root);
        setContentView(scroll);
        refreshStatus();

        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIFICATION);
        }
        if (!MiloApp.readCrash(this).isEmpty()) {
            showCrashLog();
        }
    }

    private void showCrashLog() {
        String log = MiloApp.readCrash(this);
        if (log.isEmpty()) {
            Toast.makeText(this, "没有崩溃日志", Toast.LENGTH_SHORT).show();
            return;
        }
        new AlertDialog.Builder(this)
                .setTitle("上次崩溃日志（可复制发给我）")
                .setMessage(log.length() > 4000 ? log.substring(0, 4000) : log)
                .setPositiveButton("复制并关闭", (d, w) -> {
                    ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                    if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("Milo crash", log));
                    Toast.makeText(this, "已复制", Toast.LENGTH_SHORT).show();
                    MiloApp.crashFile(this).delete();
                })
                .setNegativeButton("忽略", (d, w) -> MiloApp.crashFile(this).delete())
                .show();
    }

    @Override
    protected void onResume() {
        super.onResume();
        refreshStatus();
        if (Settings.canDrawOverlays(this) && !PetOverlayService.running) {
            startPet();
        }
    }

    private void startPet() {
        try {
            Intent i = new Intent(this, PetOverlayService.class).setAction(PetOverlayService.ACTION_START);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) startForegroundService(i);
            else startService(i);
        } catch (Exception e) {
            Toast.makeText(this, "启动失败：" + e.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    private void sync() {
        if (!PetOverlayService.running) return;
        try {
            Intent i = new Intent(this, PetOverlayService.class).setAction(PetOverlayService.ACTION_SYNC);
            startService(i);
        } catch (Exception e) {
            Toast.makeText(this, "同步失败：" + e.getMessage(), Toast.LENGTH_SHORT).show();
        }
    }

    private void play(String id) {
        if (!PetOverlayService.running) {
            Toast.makeText(this, "请先启动 Milo", Toast.LENGTH_SHORT).show();
            return;
        }
        try {
            Intent i = new Intent(this, PetOverlayService.class).setAction(PetOverlayService.ACTION_PLAY)
                    .putExtra(PetOverlayService.EXTRA_ACTION, id);
            startService(i);
        } catch (Exception e) {
            Toast.makeText(this, "动作失败：" + e.getMessage(), Toast.LENGTH_SHORT).show();
        }
    }

    private void refreshStatus() {
        boolean perm = Settings.canDrawOverlays(this);
        String s = (perm ? "悬浮窗权限：已开启" : "悬浮窗权限：未开启（需手动授权）")
                + "\n运行状态：" + (PetOverlayService.running ? "Milo 正在悬浮" : "未启动");
        statusText.setText(s);
        startButton.setText(PetOverlayService.running ? "关闭 Milo" : "启动 Milo");
    }

    private Button button(String text, android.view.View.OnClickListener l) {
        Button b = new Button(this);
        b.setText(text);
        b.setTextSize(13);
        b.setAllCaps(false);
        b.setOnClickListener(l);
        return b;
    }

    private TextView section(String title) {
        TextView t = new TextView(this);
        t.setText(title);
        t.setTextSize(14);
        t.setTextColor(0xFF6B6255);
        t.setPadding(0, dp(18), 0, dp(6));
        return t;
    }

    private LinearLayout row() {
        LinearLayout l = new LinearLayout(this);
        l.setOrientation(LinearLayout.HORIZONTAL);
        return l;
    }

    private LinearLayout.LayoutParams fullWidth() {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        p.topMargin = dp(6);
        return p;
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }
}
