package com.beautyandmusclepm.premisefield

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.opengl.Matrix
import android.os.Bundle
import android.util.Log
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.google.ar.core.Anchor
import com.google.ar.core.Config
import com.google.ar.core.Frame
import com.google.ar.core.HitResult
import com.google.ar.core.Plane
import com.google.ar.core.Pose
import com.google.ar.core.TrackingFailureReason
import com.google.ar.core.TrackingState
import io.github.sceneview.ar.ARSceneView
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.abs
import kotlin.math.hypot

/** Four manually selected floor corners. ARCore supplies tracked 3D positions; it does not infer walls. */
class RoomMeasureActivity : AppCompatActivity() {
    /** An anchor moves with ARCore's corrections, so early corners stay right while the user walks the room. */
    private class Corner(val anchor: Anchor, val pastFloor: Boolean)
    private class FloorHit(val result: HitResult, val pastFloor: Boolean)

    private val corners = mutableListOf<Corner>()
    private var markRequested = false
    private var message = ""
    private var messageUntil = 0L
    private var floorReady = false
    private lateinit var arView: ARSceneView
    private lateinit var overlay: Overlay
    private lateinit var status: TextView
    private lateinit var mark: Button
    private lateinit var undo: Button
    private lateinit var finish: Button

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.CAMERA), 71)
            return
        }
        startMeasurement()
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != 71) return
        if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) startMeasurement()
        else {
            setResult(Activity.RESULT_CANCELED, Intent().putExtra("error", "Measuring needs the camera. Allow it in Android Settings, or enter the length and width."))
            finish()
        }
    }

    private fun startMeasurement() {
        val root = FrameLayout(this)
        arView = ARSceneView(context = this, sharedActivity = this)
        root.addView(arView, FrameLayout.LayoutParams(-1, -1))
        overlay = Overlay(this)
        root.addView(overlay, FrameLayout.LayoutParams(-1, -1))

        status = TextView(this).apply {
            text = "Point at the floor and move the phone slowly."
            textSize = 16f
            setTextColor(Color.WHITE)
            setBackgroundColor(0xB3000000.toInt())
            setPadding(14.dp(), 10.dp(), 14.dp(), 10.dp())
        }
        root.addView(status, FrameLayout.LayoutParams(-1, -2, Gravity.TOP))

        val controls = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(0xB3000000.toInt())
            setPadding(12.dp(), 10.dp(), 12.dp(), 28.dp())
        }
        controls.addView(TextView(this).apply {
            text = "Aim the + where the floor meets both walls and tap Mark. Go around the room in order. Get within about 10 feet of each corner."
            setTextColor(Color.WHITE)
            textSize = 14f
        })
        val buttons = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        mark = Button(this).apply { text = "Mark corner"; isEnabled = false; setOnClickListener { markRequested = true } }
        undo = Button(this).apply { text = "Undo"; isEnabled = false; setOnClickListener { corners.removeLastOrNull()?.anchor?.detach(); messageUntil = 0; updateControls() } }
        finish = Button(this).apply { text = "Use 4 corners"; isEnabled = false; setOnClickListener { returnPoints() } }
        buttons.addView(mark, LinearLayout.LayoutParams(0, -2, 1f))
        buttons.addView(undo, LinearLayout.LayoutParams(0, -2, 0.7f))
        buttons.addView(finish, LinearLayout.LayoutParams(0, -2, 1f))
        controls.addView(buttons)
        root.addView(controls, FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM))
        // The screen draws under the status and navigation bars, so keep the text and buttons clear of them.
        ViewCompat.setOnApplyWindowInsetsListener(root) { _, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            status.setPadding(14.dp(), bars.top + 10.dp(), 14.dp(), 10.dp())
            controls.setPadding(12.dp(), 10.dp(), 12.dp(), bars.bottom + 10.dp())
            insets
        }
        setContentView(root)

        arView.sessionConfiguration = { session, config ->
            if (session.isDepthModeSupported(Config.DepthMode.AUTOMATIC)) config.depthMode = Config.DepthMode.AUTOMATIC
            config.planeFindingMode = Config.PlaneFindingMode.HORIZONTAL
            config.focusMode = Config.FocusMode.AUTO
        }
        arView.onSessionFailed = { error ->
            Log.e("RoomMeasure", "AR session failed", error)
            runOnUiThread {
                floorReady = false
                updateControls()
                say("AR could not start on this phone. Go back and enter the length and width.", 3_600_000)
            }
        }
        arView.onSessionUpdated = { _, frame -> runOnUiThread { if (!isFinishing && !isDestroyed) onFrame(frame) } }
    }

    private fun onFrame(frame: Frame) {
        val camera = frame.camera
        val wanted = markRequested
        markRequested = false
        if (camera.trackingState != TrackingState.TRACKING) {
            floorReady = false
            overlay.clear()
            updateControls()
            if (messageUntil < System.currentTimeMillis()) status.text = when (camera.trackingFailureReason) {
                TrackingFailureReason.INSUFFICIENT_LIGHT -> "Too dark. Turn on the lights."
                TrackingFailureReason.EXCESSIVE_MOTION -> "Moving too fast. Slow down."
                TrackingFailureReason.INSUFFICIENT_FEATURES -> "The floor looks too plain here. Aim at an edge, a rug or some texture."
                TrackingFailureReason.CAMERA_UNAVAILABLE -> "Another app is using the camera. Close it and try again."
                else -> "Point at the floor and move the phone slowly."
            }
            return
        }
        val hit = floorHit(frame)
        floorReady = hit != null
        if (wanted) {
            if (hit == null) say("No floor found at the +. Aim where the floor meets the wall.") else addCorner(hit)
        }
        updateControls()
        overlay.show(frame, corners.map { it.anchor.pose }, hit?.result?.hitPose)
        if (messageUntil < System.currentTimeMillis()) status.text = when {
            corners.size == 4 -> summary()
            hit == null -> "Aim the + at the floor. Move slowly until it turns green."
            else -> "Aim at corner ${corners.size + 1} of 4, then tap Mark corner."
        }
    }

    /**
     * ARCore's detected floor often stops short of the walls. Use a point inside it when there is one; otherwise extend
     * the same flat floor to the +. Once a corner is marked, only that floor level counts, so tables are ignored.
     */
    private fun floorHit(frame: Frame): FloorHit? {
        val level = corners.firstOrNull()?.anchor?.pose?.ty()
        val hits = frame.hitTest(arView.width / 2f, arView.height / 2f).filter { hit ->
            val plane = hit.trackable as? Plane ?: return@filter false
            plane.type == Plane.Type.HORIZONTAL_UPWARD_FACING && plane.trackingState == TrackingState.TRACKING &&
                plane.subsumedBy == null && hit.distance < 12f && (level == null || abs(hit.hitPose.ty() - level) < 0.15f)
        }
        hits.firstOrNull { (it.trackable as Plane).isPoseInPolygon(it.hitPose) }?.let { return FloorHit(it, false) }
        return hits.minByOrNull { it.hitPose.ty() }?.let { FloorHit(it, true) }
    }

    private fun addCorner(hit: FloorHit) {
        if (corners.size >= 4) return
        val pose = hit.result.hitPose
        if (corners.any { distance(it.anchor.pose, pose) < 0.3 }) {
            say("That is too close to a corner you already marked.")
            return
        }
        try { corners.add(Corner(hit.result.createAnchor(), hit.pastFloor)) }
        catch (error: Exception) {
            Log.w("RoomMeasure", "Could not anchor the corner", error)
            say("Tracking slipped. Hold still and mark that corner again.")
            return
        }
        messageUntil = 0
    }

    private fun summary(): String {
        val p = corners.map { it.anchor.pose }
        val sides = p.indices.map { distance(p[it], p[(it + 1) % 4]) }
        val gap = maxOf(abs(sides[0] - sides[2]), abs(sides[1] - sides[3]))
        val size = "About ${feet((sides[0] + sides[2]) / 2)} by ${feet((sides[1] + sides[3]) / 2)}."
        return when {
            gap > 0.3 && gap > 0.08 * sides.max() -> "$size Opposite walls differ by ${feet(gap)}. If the room is rectangular, undo and mark again."
            corners.any { it.pastFloor } -> "$size Part of the floor was estimated, so check one wall with a tape measure."
            else -> "$size Tap Use 4 corners."
        }
    }

    private fun updateControls() {
        mark.isEnabled = floorReady && corners.size < 4
        undo.isEnabled = corners.isNotEmpty()
        finish.isEnabled = corners.size == 4
    }

    private fun say(text: String, millis: Long = 3000) {
        message = text
        messageUntil = System.currentTimeMillis() + millis
        status.text = message
    }

    private fun returnPoints() {
        if (corners.size != 4) return
        if (corners.any { it.anchor.trackingState == TrackingState.STOPPED }) {
            say("AR lost one of the corners. Undo and mark them again.")
            return
        }
        val array = JSONArray()
        for (corner in corners) corner.anchor.pose.let { array.put(JSONObject().put("x", it.tx().toDouble()).put("z", it.tz().toDouble())) }
        setResult(Activity.RESULT_OK, Intent().putExtra("points", array.toString()))
        finish()
    }

    private fun Int.dp(): Int = (this * resources.displayMetrics.density).toInt()

    /** Draws the crosshair, marked corners and wall lengths over the camera, so a bad corner is easy to spot. */
    private class Overlay(context: Context) : View(context) {
        private val density = resources.displayMetrics.density
        private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE; strokeWidth = 3 * density }
        private val dot = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFF2E7D32.toInt() }
        private val label = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.WHITE; textSize = 17 * density; textAlign = Paint.Align.CENTER; isFakeBoldText = true
            setShadowLayer(4 * density, 0f, 0f, Color.BLACK)
        }
        private val aim = Paint(Paint.ANTI_ALIAS_FLAG).apply { strokeWidth = 3 * density; setShadowLayer(3 * density, 0f, 0f, Color.BLACK) }
        private val matrix = FloatArray(16)
        private var poses = emptyList<Pose>()
        private var target: Pose? = null

        fun clear() { poses = emptyList(); target = null; invalidate() }

        fun show(frame: Frame, corners: List<Pose>, hit: Pose?) {
            val view = FloatArray(16)
            val projection = FloatArray(16)
            frame.camera.getViewMatrix(view, 0)
            frame.camera.getProjectionMatrix(projection, 0, 0.05f, 100f)
            Matrix.multiplyMM(matrix, 0, projection, 0, view, 0)
            poses = corners
            target = hit
            invalidate()
        }

        private fun project(pose: Pose): Pair<Float, Float>? {
            val out = FloatArray(4)
            Matrix.multiplyMV(out, 0, matrix, 0, floatArrayOf(pose.tx(), pose.ty(), pose.tz(), 1f), 0)
            if (out[3] <= 0.05f) return null // behind the camera
            return Pair((out[0] / out[3] + 1) / 2 * width, (1 - out[1] / out[3]) / 2 * height)
        }

        private fun wall(canvas: Canvas, from: Pose, to: Pose) {
            val a = project(from) ?: return
            val b = project(to) ?: return
            canvas.drawLine(a.first, a.second, b.first, b.second, line)
            canvas.drawText(feet(distance(from, to)), (a.first + b.first) / 2, (a.second + b.second) / 2 - 8 * density, label)
        }

        override fun onDraw(canvas: Canvas) {
            for (i in 1 until poses.size) wall(canvas, poses[i - 1], poses[i])
            if (poses.size == 4) wall(canvas, poses[3], poses[0])
            else if (poses.isNotEmpty()) target?.let { wall(canvas, poses.last(), it) }
            poses.forEachIndexed { i, pose ->
                project(pose)?.let { (x, y) ->
                    canvas.drawCircle(x, y, 13 * density, dot)
                    canvas.drawText("${i + 1}", x, y + 6 * density, label)
                }
            }
            aim.color = if (target != null) 0xFF69F0AE.toInt() else Color.WHITE
            val x = width / 2f
            val y = height / 2f
            canvas.drawLine(x - 18 * density, y, x + 18 * density, y, aim)
            canvas.drawLine(x, y - 18 * density, x, y + 18 * density, aim)
        }
    }

    private companion object {
        fun distance(a: Pose, b: Pose): Double = hypot((a.tx() - b.tx()).toDouble(), (a.tz() - b.tz()).toDouble())
        fun feet(meters: Double): String = String.format(java.util.Locale.US, "%.1f ft", meters * 3.280839895)
    }
}
