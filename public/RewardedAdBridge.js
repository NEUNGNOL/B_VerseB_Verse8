// Project A ↔ Verse8 보상형 광고 브리지
// Unity(jslib)가 window.ProjectARewardedAd.show(placementId)를 부르고,
// 여기서는 결과 글자("completed" | "skipped" | "unavailable" | "failed")만 돌려준다.
// 보상 지급·하루 횟수 제한·저장은 Unity가 담당한다.
//   예) placementId "gacha_ticket": 가챠 화면 '광고 보고 티켓 받기' (1회 1장, 하루 10번)
(function () {
  "use strict";

  // Verse8 공식 광고 SDK (@verse8/ads). 버전을 고정해 갑작스런 변경을 막는다.
  var SDK_URL = "https://unpkg.com/@verse8/ads@0.5.1/dist/index.global.js";
  var SDK_LOAD_TIMEOUT_MS = 10000;   // SDK 스크립트 로드 대기
  var AD_TIMEOUT_MS = 120000;        // 광고 1회 전체 대기 상한 (호스트가 응답하지 않을 때 대비)

  var sdkPromise = null;

  function hasSdk() {
    return !!(window.Verse8Ads && typeof window.Verse8Ads.showRewarded === "function");
  }

  // SDK를 한 번만 불러온다. 성공하면 true, 실패하면 false로 끝난다 (reject 없음).
  function loadSdk() {
    if (hasSdk()) return Promise.resolve(true);
    if (sdkPromise) return sdkPromise;
    sdkPromise = new Promise(function (resolve) {
      var done = false;
      function finish(ok) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (!ok) sdkPromise = null; // 다음 호출에서 다시 시도
        resolve(ok);
      }
      var timer = setTimeout(function () { finish(hasSdk()); }, SDK_LOAD_TIMEOUT_MS);
      try {
        var s = document.createElement("script");
        s.src = SDK_URL;
        s.async = true;
        s.onload = function () { finish(hasSdk()); };
        s.onerror = function () { finish(false); };
        (document.head || document.documentElement).appendChild(s);
      } catch (e) {
        finish(false);
      }
    });
    return sdkPromise;
  }

  // Verse8Ads 결과 → 브리지 결과 글자
  function toResult(r) {
    if (!r || typeof r !== "object") return "failed";
    if (r.status === "rewarded") return "completed";
    if (r.status === "dismissed") return "skipped";
    if (r.status === "failed") {
      var code = r.error && r.error.code;
      var msg = r.error && r.error.message;
      if (code === "unsupported_env") return "unavailable"; // Verse8 밖(로컬 실행 등)
      if (code === "busy") return "unavailable";            // 다른 광고가 아직 진행 중
      if (code === "platform_error" && msg === "no_fill") return "unavailable"; // 볼 광고 없음
      return "failed";
    }
    return "failed";
  }

  function show(placementId) {
    return new Promise(function (resolve) {
      var settled = false;
      function finish(result) {
        if (settled) return;
        settled = true;
        clearTimeout(guard);
        resolve(result);
      }
      // 어떤 경우에도 한 번은 끝나도록 하는 안전장치 (SDK 로드 + 광고 시간)
      var guard = setTimeout(function () { finish("failed"); }, SDK_LOAD_TIMEOUT_MS + AD_TIMEOUT_MS + 5000);

      try {
        if (typeof placementId !== "string" || placementId.length === 0) {
          console.warn("[RewardedAd] placementId가 비어 있습니다.");
          finish("failed");
          return;
        }
        loadSdk().then(function (ok) {
          if (!ok) {
            console.warn("[RewardedAd] Verse8 광고 SDK를 불러오지 못했습니다.");
            finish("failed");
            return;
          }
          try {
            window.Verse8Ads.showRewarded({ placementId: placementId, timeoutMs: AD_TIMEOUT_MS })
              .then(function (r) {
                var result = toResult(r);
                if (result !== "completed" && result !== "skipped") {
                  console.warn("[RewardedAd] " + placementId + " → " + result, r && r.error);
                }
                finish(result);
              }, function (e) {
                console.warn("[RewardedAd] 광고 오류", e);
                finish("failed");
              });
          } catch (e) {
            console.warn("[RewardedAd] 광고 오류", e);
            finish("failed");
          }
        }, function () { finish("failed"); });
      } catch (e) {
        console.warn("[RewardedAd] 광고 오류", e);
        finish("failed");
      }
    });
  }

  window.ProjectARewardedAd = { show: show };

  // 첫 광고 요청 때 기다리지 않도록 미리 불러 둔다.
  loadSdk();
})();
