/**
 * Line98 Renew - Native Capacitor & Google AdMob Bridge
 * ----------------------------------------------------
 * Ho tro:
 *  - Google AdMob Banner (LARGE_BANNER / ADAPTIVE_BANNER) o day man hinh
 *  - Google AdMob Interstitial Ad khi bam nut Choi lai / Choi moi
 *  - Google AdMob Rewarded Ad cho tinh nang Clear 5 / Xoa 5 bong
 *  - iOS ATT (App Tracking Transparency) & UMP Consent
 *  - Tam dung / tiep tuc am thanh khi an app hoac xem quang cao
 *  - Nut Back vat ly tren Android
 *
 * QUAN TRONG:
 *  Mac dinh dang dung Google Test ID. Truoc khi build ban Release len Store,
 *  hay cap nhat file native-config/admob-ids.json roi chay:
 *     npm run patch:native && npm run sync
 */
(function (global) {
  "use strict";

  // === BEGIN_ADMOB_CONFIG ===
  const AD_CONFIG = {
    isTesting: true,
    interstitialCooldownSec: 60,
    android: {
      bannerAdId: "ca-app-pub-3940256099942544/6300978111",
      interstitialAdId: "ca-app-pub-3940256099942544/1033173712",
      rewardedAdId: "ca-app-pub-3940256099942544/5224354917"
    },
    ios: {
      bannerAdId: "ca-app-pub-3940256099942544/2934735716",
      interstitialAdId: "ca-app-pub-3940256099942544/4411468910",
      rewardedAdId: "ca-app-pub-3940256099942544/1712485313"
    }
  };
  // === END_ADMOB_CONFIG ===

  let initialized = false;
  let bannerVisible = false;
  let rewardedReady = false;
  let rewardedLoading = false;
  let interstitialReady = false;
  let interstitialLoading = false;
  let interstitialDismissResolver = null;
  let hasInterstitialListeners = false;
  let lastInterstitialAt = 0;

  let onAudioSuspendCb = null;
  let onAudioResumeCb = null;
  let onBannerStateCb = null;

  function getCapacitor() {
    return global.Capacitor || null;
  }

  function isNative() {
    const cap = getCapacitor();
    return Boolean(cap && typeof cap.isNativePlatform === "function" && cap.isNativePlatform());
  }

  function getPlatform() {
    const cap = getCapacitor();
    return cap && typeof cap.getPlatform === "function" ? cap.getPlatform() : "web";
  }

  function getPlugin(name) {
    const cap = getCapacitor();
    return cap && cap.Plugins ? cap.Plugins[name] || null : null;
  }

  function getPlatformAdIds() {
    return getPlatform() === "ios" ? AD_CONFIG.ios : AD_CONFIG.android;
  }

  function isTestingMode() {
    return Boolean(AD_CONFIG.isTesting);
  }

  function getInterstitialCooldownMs() {
    // O che do test de 0s de ban kiem thu nut Choi lai / Choi moi ngay lap tuc
    if (AD_CONFIG.isTesting) return 0;
    const sec = Number(AD_CONFIG.interstitialCooldownSec);
    return (Number.isFinite(sec) && sec >= 0 ? sec : 60) * 1000;
  }

  async function setupStatusBarAndAppEvents() {
    const StatusBar = getPlugin("StatusBar");
    if (StatusBar) {
      try {
        await StatusBar.setOverlaysWebView({ overlay: false });
        await StatusBar.setBackgroundColor({ color: "#000080" });
      } catch (_) {}
    }

    const App = getPlugin("App");
    if (App && typeof App.addListener === "function") {
      App.addListener("appStateChange", ({ isActive }) => {
        if (isActive) {
          if (typeof onAudioResumeCb === "function") onAudioResumeCb();
        } else {
          if (typeof onAudioSuspendCb === "function") onAudioSuspendCb();
        }
      });

      App.addListener("backButton", () => {
        const openModal = document.querySelector(".modal-backdrop.open");
        if (openModal && openModal.id !== "adModal" && openModal.id !== "interstitialModal") {
          openModal.classList.remove("open");
          return;
        }
        if (typeof App.minimizeApp === "function") {
          App.minimizeApp();
        } else if (typeof App.exitApp === "function") {
          App.exitApp();
        }
      });
    }
  }

  async function requestConsentAndTracking(AdMob) {
    // 1. iOS App Tracking Transparency (ATT)
    if (getPlatform() === "ios" && typeof AdMob.trackingAuthorizationStatus === "function") {
      try {
        const status = await AdMob.trackingAuthorizationStatus();
        if (status && status.status === "notDetermined" && typeof AdMob.requestTrackingAuthorization === "function") {
          await AdMob.requestTrackingAuthorization();
        }
      } catch (e) {
        console.warn("[Line98Native] ATT warning:", e);
      }
    }

    // 2. Google UMP Consent (EEA/UK GDPR)
    if (typeof AdMob.requestConsentInfo === "function") {
      try {
        const consentInfo = await AdMob.requestConsentInfo();
        if (consentInfo && consentInfo.isConsentFormAvailable && consentInfo.status === "REQUIRED") {
          if (typeof AdMob.showConsentForm === "function") {
            await AdMob.showConsentForm();
          }
        }
      } catch (e) {
        console.warn("[Line98Native] UMP consent warning:", e);
      }
    }
  }

  function registerInterstitialListeners(AdMob) {
    if (hasInterstitialListeners || !AdMob || typeof AdMob.addListener !== "function") return;
    try {
      const finishWait = () => {
        if (typeof interstitialDismissResolver === "function") {
          const resolve = interstitialDismissResolver;
          interstitialDismissResolver = null;
          resolve();
        }
      };

      AdMob.addListener("onInterstitialAdLoaded", () => {
        interstitialReady = true;
      });
      AdMob.addListener("onInterstitialAdFailedToLoad", () => {
        interstitialReady = false;
      });
      AdMob.addListener("onInterstitialAdDismissed", () => {
        interstitialReady = false;
        finishWait();
      });
      AdMob.addListener("onInterstitialAdFailedToShow", () => {
        interstitialReady = false;
        finishWait();
      });
      hasInterstitialListeners = true;
    } catch (e) {
      console.warn("[Line98Native] Interstitial listeners warning:", e);
    }
  }

  async function prepareInterstitial() {
    if (!isNative() || interstitialLoading) return false;
    const AdMob = getPlugin("AdMob");
    if (!AdMob || typeof AdMob.prepareInterstitial !== "function") return false;

    interstitialLoading = true;
    try {
      await AdMob.prepareInterstitial({
        adId: getPlatformAdIds().interstitialAdId,
        isTesting: Boolean(AD_CONFIG.isTesting)
      });
      interstitialReady = true;
      return true;
    } catch (e) {
      interstitialReady = false;
      console.warn("[Line98Native] prepareInterstitial failed:", e);
      return false;
    } finally {
      interstitialLoading = false;
    }
  }

  async function showInterstitialOnReplay(options) {
    options = options || {};
    const ignoreCooldown = Boolean(options.force);

    if (!isNative()) {
      return { nativeHandled: false, shown: false };
    }

    const AdMob = getPlugin("AdMob");
    if (!AdMob || typeof AdMob.showInterstitial !== "function") {
      return { nativeHandled: false, shown: false };
    }

    const now = Date.now();
    const cooldownMs = getInterstitialCooldownMs();
    if (!ignoreCooldown && cooldownMs > 0 && now - lastInterstitialAt < cooldownMs) {
      return { nativeHandled: true, shown: false, skippedByCooldown: true };
    }

    if (typeof onAudioSuspendCb === "function") onAudioSuspendCb();

    try {
      if (!interstitialReady) {
        const ok = await prepareInterstitial();
        if (!ok) {
          return { nativeHandled: true, shown: false, error: "not_ready" };
        }
      }

      const waitDismiss = hasInterstitialListeners
        ? new Promise((resolve) => {
            interstitialDismissResolver = resolve;
            // Bao ve chong treo: tu dong giai phong neu su kien native khong phan hoi
            setTimeout(() => {
              if (interstitialDismissResolver === resolve) {
                interstitialDismissResolver = null;
                resolve();
              }
            }, 45000);
          })
        : Promise.resolve();

      await AdMob.showInterstitial();
      interstitialReady = false;
      lastInterstitialAt = Date.now();

      await waitDismiss;
      return { nativeHandled: true, shown: true };
    } catch (e) {
      interstitialReady = false;
      interstitialDismissResolver = null;
      console.warn("[Line98Native] showInterstitial error:", e);
      return { nativeHandled: true, shown: false, error: "failed" };
    } finally {
      if (typeof onAudioResumeCb === "function") onAudioResumeCb();
      setTimeout(() => {
        prepareInterstitial();
      }, 1500);
    }
  }

  async function prepareRewarded() {
    if (!isNative() || rewardedLoading) return false;
    const AdMob = getPlugin("AdMob");
    if (!AdMob || typeof AdMob.prepareRewardVideoAd !== "function") return false;

    rewardedLoading = true;
    try {
      await AdMob.prepareRewardVideoAd({
        adId: getPlatformAdIds().rewardedAdId,
        isTesting: Boolean(AD_CONFIG.isTesting)
      });
      rewardedReady = true;
      return true;
    } catch (e) {
      rewardedReady = false;
      console.warn("[Line98Native] prepareRewardVideoAd failed:", e);
      return false;
    } finally {
      rewardedLoading = false;
    }
  }

  async function showBanner(preferLarge) {
    if (!isNative()) return false;
    const AdMob = getPlugin("AdMob");
    if (!AdMob || typeof AdMob.showBanner !== "function") return false;

    const adSize = preferLarge ? "LARGE_BANNER" : "ADAPTIVE_BANNER";
    try {
      await AdMob.showBanner({
        adId: getPlatformAdIds().bannerAdId,
        adSize,
        position: "BOTTOM_CENTER",
        margin: 0,
        isTesting: Boolean(AD_CONFIG.isTesting)
      });
      bannerVisible = true;
      if (typeof onBannerStateCb === "function") onBannerStateCb(true, adSize);
      return true;
    } catch (e) {
      bannerVisible = false;
      if (typeof onBannerStateCb === "function") onBannerStateCb(false, adSize);
      console.warn("[Line98Native] showBanner failed:", e);
      return false;
    }
  }

  async function init(options) {
    options = options || {};
    onAudioSuspendCb = options.onAudioSuspend || null;
    onAudioResumeCb = options.onAudioResume || null;
    onBannerStateCb = options.onBannerState || null;

    if (initialized || !isNative()) return false;
    initialized = true;

    await setupStatusBarAndAppEvents();

    const AdMob = getPlugin("AdMob");
    if (!AdMob) return false;

    try {
      await requestConsentAndTracking(AdMob);

      await AdMob.initialize({
        initializeForTesting: Boolean(AD_CONFIG.isTesting)
      });

      registerInterstitialListeners(AdMob);

      // Tu dong chon LARGE_BANNER (320x100) neu man hinh du cao, nguoc lai ADAPTIVE_BANNER (~50-60px)
      const preferLarge = window.innerHeight >= 700;
      await showBanner(preferLarge);
      prepareInterstitial();
      prepareRewarded();
      return true;
    } catch (e) {
      console.warn("[Line98Native] AdMob init failed:", e);
      return false;
    }
  }

  async function showRewardedClear5() {
    if (!isNative()) {
      return { nativeHandled: false, rewarded: false };
    }

    const AdMob = getPlugin("AdMob");
    if (!AdMob || typeof AdMob.showRewardVideoAd !== "function") {
      return { nativeHandled: false, rewarded: false };
    }

    if (typeof onAudioSuspendCb === "function") onAudioSuspendCb();

    try {
      if (!rewardedReady) {
        const ok = await prepareRewarded();
        if (!ok) {
          if (typeof onAudioResumeCb === "function") onAudioResumeCb();
          return { nativeHandled: true, rewarded: false, error: "not_ready" };
        }
      }

      const result = await AdMob.showRewardVideoAd();
      rewardedReady = false;

      // Capacitor AdMob tra ve { type, amount } khi nguoi choi xem het video
      const rewarded = Boolean(result && (result.amount > 0 || result.type));
      return { nativeHandled: true, rewarded };
    } catch (e) {
      rewardedReady = false;
      console.warn("[Line98Native] showRewardVideoAd error:", e);
      return { nativeHandled: true, rewarded: false, error: "failed" };
    } finally {
      if (typeof onAudioResumeCb === "function") onAudioResumeCb();
      setTimeout(() => {
        prepareRewarded();
      }, 1200);
    }
  }

  global.Line98Native = {
    isNative,
    getPlatform,
    isTestingMode,
    getInterstitialCooldownMs,
    init,
    showBanner,
    showInterstitialOnReplay,
    showRewardedClear5,
    isBannerVisible: () => bannerVisible
  };
})(window);
