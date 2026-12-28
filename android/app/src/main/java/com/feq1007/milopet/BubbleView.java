package com.feq1007.milopet;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.util.AttributeSet;
import android.view.View;

/** Cream speech bubble with a triangular pointer on its left (or right) edge. */
public class BubbleView extends View {
    private String text = "";
    private boolean arrowLeft = true;
    private final Paint bg = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint border = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint textPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF box = new RectF();
    private final Path arrow = new Path();

    public BubbleView(Context c) {
        super(c);
        bg.setColor(0xFFFDF8F0);
        border.setColor(0xFFC6B8A0);
        border.setStyle(Paint.Style.STROKE);
        border.setStrokeWidth(dp(1));
        textPaint.setColor(0xFF2B3442);
        textPaint.setTextSize(sp(13));
        textPaint.setFakeBoldText(false);
    }

    public BubbleView(Context c, AttributeSet attrs) {
        this(c);
    }

    public void setText(String value) {
        text = value == null ? "" : value;
        requestLayout();
        invalidate();
    }

    public void setArrowLeft(boolean left) {
        if (arrowLeft != left) {
            arrowLeft = left;
            invalidate();
        }
    }

    @Override
    protected void onMeasure(int wSpec, int hSpec) {
        float arrowW = dp(9);
        float pad = dp(12);
        float tw = textPaint.measureText(text);
        int w = (int) Math.ceil(tw + pad * 2 + arrowW + dp(2));
        int h = (int) Math.ceil(dp(36));
        setMeasuredDimension(Math.min(w, (int) dp(300)), h);
    }

    @Override
    protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        float arrowW = dp(9);
        float half = dp(6);
        float h = getHeight();
        float left = arrowLeft ? arrowW : 0;
        float right = arrowLeft ? getWidth() : getWidth() - arrowW;
        box.set(left, 0, right, h);

        // Pointer triangle first, then rounded body on top for a clean seam.
        arrow.reset();
        if (arrowLeft) {
            arrow.moveTo(left, h / 2 - half);
            arrow.lineTo(0, h / 2);
            arrow.lineTo(left, h / 2 + half);
        } else {
            arrow.moveTo(right, h / 2 - half);
            arrow.lineTo(getWidth(), h / 2);
            arrow.lineTo(right, h / 2 + half);
        }
        arrow.close();
        canvas.drawPath(arrow, bg);

        float radius = dp(14);
        canvas.drawRoundRect(box, radius, radius, bg);
        canvas.drawRoundRect(box, radius, radius, border);
        canvas.drawPath(arrow, bg);
        // Redraw the two slanted edges of the pointer.
        canvas.drawLine(left, h / 2 - half, 0, h / 2, border);
        canvas.drawLine(0, h / 2, left, h / 2 + half, border);
        if (!arrowLeft) {
            canvas.drawLine(right, h / 2 - half, getWidth(), h / 2, border);
            canvas.drawLine(getWidth(), h / 2, right, h / 2 + half, border);
        }

        Paint.FontMetrics fm = textPaint.getFontMetrics();
        float tx = arrowLeft ? left + dp(12) : dp(12);
        float ty = h / 2 - (fm.ascent + fm.descent) / 2;
        canvas.drawText(text, tx, ty, textPaint);
    }

    private float dp(int v) {
        return v * getResources().getDisplayMetrics().density;
    }

    private float sp(int v) {
        return v * getResources().getDisplayMetrics().scaledDensity;
    }
}
