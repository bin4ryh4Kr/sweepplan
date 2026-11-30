package com.beautyandmusclepm.premisefield

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.util.Log
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import com.google.ar.core.Config
import com.google.ar.core.Plane
import com.google.ar.core.TrackingState
import io.github.sceneview.ar.ARSceneView
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.abs
import kotlin.math.hypot

/** Four manually selected floor corners. ARCore supplies tracked 3D positions; it does not infer walls. */
class RoomMeasureActivity : AppCompatActivity() {
    private data class FloorPoint(val x: Float, val y: Float, val z: Float)
    private val points = mutableListOf<FloorPoint>()
    private val markRequested = AtomicBoolean(false)
    private var depthSupported = false
    private lateinit var arView: ARSceneView
    private lateinit var status: TextView
    private lateinit var mark: Button
    private lateinit var undo: Button
    private lateinit var finish: Button

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.CAMERA), 71)
            return
        }
        startMeasurement()
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == 71 && grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) startMeasurement()
        else finish()
    }

    private fun startMeasurement() {
        val root = FrameLayout(this)
        arView = ARSceneView(context = this, sharedActivity = this)
        root.addView(arView, FrameLayout.LayoutParams(-1, -1))

        val crosshair = TextView(this).apply {
            text = "+"
            textSize = 46f
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
            setShadowLayer(4f, 1f, 1f, Color.BLACK)
        }
        root.addView(crosshair, FrameLayout.LayoutParams(90.dp(), 90.dp(), Gravity.CENTER))

        status = TextView(this).apply {
            text = "Move the camera slowly until ARCore finds the floor."
            textSize = 16f
            setTextColor(Color.WHITE)
            setBackgroundColor(0xB3000000.toInt())
            setPadding(14.dp(), 10.dp(), 14.dp(), 10.dp())
        }
        root.addView(status, FrameLayout.LayoutParams(-1, -2, Gravity.TOP).apply { topMargin = 20.dp() })

        val controls = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(0xB3000000.toInt())
            setPadding(12.dp(), 10.dp(), 12.dp(), 16.dp())
        }
        val help = TextView(this).apply {
            text = "Aim the + at each floor corner and tap Mark. Walk around the room in order. Use four corners for a rectangular room."
            setTextColor(Color.WHITE)
            textSize = 14f
        }
        controls.addView(help)
        val buttons = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        mark = Button(this).apply { text = "Mark corner"; isEnabled = false; setOnClickListener { markRequested.set(true) } }
        undo = Button(this).apply { text = "Undo"; isEnabled = false; setOnClickListener { if (points.isNotEmpty()) points.removeAt(points.lastIndex); updateControls() } }
        finish = Button(this).apply { text = "Use 4 corners"; isEnabled = false; setOnClickListener { returnPoints() } }
        buttons.addView(mark, LinearLayout.LayoutParams(0, -2, 1f))
        buttons.addView(undo, LinearLayout.LayoutParams(0, -2, 0.7f))
        buttons.addView(finish, LinearLayout.LayoutParams(0, -2, 1f))
        controls.addView(buttons)
        root.addView(controls, FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM))
        setContentView(root)

        arView.sessionConfiguration = { session, config ->
            depthSupported = session.isDepthModeSupported(Config.DepthMode.AUTOMATIC)
            if (depthSupported) config.depthMode = Config.DepthMode.AUTOMATIC
            runOnUiThread {
                status.text = if (depthSupported) "Find the floor, then mark corner 1 of 4."
                else "Find the floor, then mark corner 1 of 4. Depth is unavailable, so verify with a tape measure."
                // Plane hit-tests work on ARCore devices without Depth mode too.
                mark.isEnabled = true
            }
        }
        arView.onSessionFailed = { error ->
            Log.e("premisefieldRoomMeasure", "AR session failed", error)
            runOnUiThread { status.text = "AR measurement unavailable: ${error.javaClass.simpleName}"; mark.isEnabled = false }
        }
        arView.onSessionUpdated = sessionUpdate@{ _, frame ->
            if (!markRequested.getAndSet(false)) return@sessionUpdate
            if (frame.camera.trackingState != TrackingState.TRACKING) {
                runOnUiThread { status.text = "Tracking is unstable. Move the camera slowly and try again." }
                return@sessionUpdate
            }
            val hit = frame.hitTest(arView.width / 2f, arView.height / 2f).firstOrNull { result ->
                val plane = result.trackable as? Plane
                plane?.type == Plane.Type.HORIZONTAL_UPWARD_FACING && plane.trackingState == TrackingState.TRACKING && plane.isPoseInPolygon(result.hitPose)
            }
            if (hit == null) {
                runOnUiThread { status.text = "No tracked floor at +. Aim at a visible floor corner." }
                return@sessionUpdate
            }
            val pose = hit.hitPose
            val next = FloorPoint(pose.tx(), pose.ty(), pose.tz())
            runOnUiThread { addPoint(next) }
        }
    }

    private fun addPoint(next: FloorPoint) {
        if (points.size >= 4) return
        if (points.isNotEmpty()) {
            if (abs(next.y - points[0].y) > 0.15f) {
                status.text = "That point is on a different floor level. Try again."
                return
            }
            val last = points.last()
            if (hypot((next.x - last.x).toDouble(), (next.z - last.z).toDouble()) < 0.3) {
                status.text = "Move at least one foot to the next corner."
                return
            }
        }
        points.add(next)
        updateControls()
    }

    private fun updateControls() {
        status.text = if (points.size == 4) "Four points captured. Review the area in SweepPlan." else "${points.size} of 4 corners marked. Aim at the next floor corner."
        mark.isEnabled = points.size < 4
        undo.isEnabled = points.isNotEmpty()
        finish.isEnabled = points.size == 4
    }

    private fun returnPoints() {
        if (points.size != 4) return
        val array = JSONArray()
        for (point in points) array.put(JSONObject().put("x", point.x.toDouble()).put("z", point.z.toDouble()))
        setResult(Activity.RESULT_OK, Intent().putExtra("points", array.toString()))
        finish()
    }

    private fun Int.dp(): Int = (this * resources.displayMetrics.density).toInt()
}
