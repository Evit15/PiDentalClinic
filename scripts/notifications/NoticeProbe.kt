package vn.pidental.pi_dental_clinic

import android.app.NotificationManager
import com.google.android.gms.tasks.Tasks
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

fun syntheticToken() = Tasks.forResult("synthetic-notice-device-000001")

fun installProbe(activity: MainActivity, engine: FlutterEngine) {
    val manager = activity.getSystemService(NotificationManager::class.java)
    val prefs = activity.getSharedPreferences("notice_installation",0)
    val cold = prefs.getString("cold",null)
    if (cold != null) {
        prefs.edit().remove("cold").apply()
        activity.intent.action = "vn.pidental.OPEN_NOTICE"
        activity.intent.replaceExtras(android.os.Bundle().apply {
            putString("notice",cold)
            putString("nonce",prefs.getString(cold,null))
        })
    }
    MethodChannel(engine.dartExecutor.binaryMessenger,"test/notice").setMethodCallHandler { call,result ->
        when (call.method) {
            "restarted" -> return@setMethodCallHandler result.success(cold != null)
            "background" -> {
                val data = call.arguments as Map<String,String>
                check(activity.moveTaskToBack(true))
                val handler = android.os.Handler(android.os.Looper.getMainLooper())
                // A loaded emulator can take several frames to stop and post.
                // Keep the original assertions and fail within a bounded deadline.
                val deadline = android.os.SystemClock.elapsedRealtime() + 10000
                fun pollBackground(posted: Boolean) {
                    if (android.os.SystemClock.elapsedRealtime() >= deadline) {
                        result.error("TIMEOUT", "Background notice not confirmed", null)
                        return
                    }
                    val stopped = !activity.hasWindowFocus() &&
                        !activity.lifecycle.currentState.isAtLeast(androidx.lifecycle.Lifecycle.State.STARTED)
                    if (stopped && !posted) {
                        present(activity, data)
                        handler.postDelayed({ pollBackground(true) }, 100)
                        return
                    }
                    val notice = manager.activeNotifications.singleOrNull { it.tag == data["id"] }
                    if (stopped && posted && notice != null) {
                        check(notice.notification.contentIntent != null)
                        check(notice.notification.channelId == "access")
                        android.util.Log.i("NoticeProbe", "PI_NOTICE_BACKGROUND_OK")
                        result.success(true)
                        return
                    }
                    handler.postDelayed({ pollBackground(posted) }, 100)
                }
                handler.postDelayed({ pollBackground(false) }, 100)
                return@setMethodCallHandler
            }
            "present" -> present(activity,call.arguments as Map<String,String>)
            "tap" -> manager.activeNotifications.single { it.tag == call.arguments }.notification.contentIntent.send()
            "cold" -> prefs.edit().putString("cold",call.arguments as String).commit()
        }
        result.success(manager.activeNotifications.map { it.tag })
    }
}
