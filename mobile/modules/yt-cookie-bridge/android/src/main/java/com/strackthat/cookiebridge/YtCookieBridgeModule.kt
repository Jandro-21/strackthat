package com.strackthat.cookiebridge

import android.webkit.CookieManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class YtCookieBridgeModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("YtCookieBridge")

    Function("getCookies") { url: String ->
      val manager = CookieManager.getInstance()
      manager.flush()
      manager.getCookie(url) ?: ""
    }

    Function("clearCookies") {
      val manager = CookieManager.getInstance()
      manager.removeAllCookies(null)
      manager.flush()
    }
  }
}
