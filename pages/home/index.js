const planService = require("../../services/plan");
const raceService = require("../../services/race");
const weatherService = require("../../services/weather");
const LAST_WEATHER_LOCATION_KEY = "last_weather_location";
const LOCATION_TIMEOUT_COOLDOWN_MS = 10 * 60 * 1000;

function loadLastWeatherLocation() {
  try {
    const value = wx.getStorageSync(LAST_WEATHER_LOCATION_KEY);
    if (!value || !value.latitude || !value.longitude) {
      return null;
    }
    return {
      latitude: Number(value.latitude),
      longitude: Number(value.longitude),
    };
  } catch (error) {
    return null;
  }
}

function saveLastWeatherLocation(location) {
  try {
    wx.setStorageSync(LAST_WEATHER_LOCATION_KEY, location);
  } catch (error) {
    // ignore storage error
  }
}

function resolveWeatherSourceText(error, hasLocation) {
  const errMsg = String((error && error.message) || "");
  if (!hasLocation) {
    return "定位失败，显示示例天气";
  }
  if (errMsg.includes("AMAP_KEY_MISSING")) {
    return "天气服务未配置高德Key";
  }
  if (errMsg.includes("INVALID_USER_KEY")) {
    return "高德Key无效，请检查Key配置";
  }
  if (errMsg.includes("USERKEY_PLAT_NOMATCH")) {
    return "高德Key平台不匹配，请使用Web服务Key";
  }
  if (errMsg.includes("DAILY_QUERY_OVER_LIMIT")) {
    return "高德天气接口今日配额已用完";
  }
  if (errMsg.includes("HTTP_403")) {
    return "天气接口403，请检查高德Key权限";
  }
  if (errMsg.toLowerCase().includes("timeout")) {
    return "天气服务超时，显示示例天气";
  }
  return "天气服务异常，显示示例天气";
}

function buildTargetRaceCards(targetRaces) {
  return (targetRaces || []).slice(0, 3).map((item) => {
    const displayDate = item.displayDate || item.date || item.rawDateText || "待公布";
    if (item.countdown && item.countdown.isUnknown) {
      return {
        id: item.id,
        name: item.name,
        city: item.city,
        date: displayDate,
        countdownSummary: "比赛日期待公布",
        weeksBadgeText: "待定",
      };
    }
    if (item.countdown && item.countdown.isOver) {
      return {
        id: item.id,
        name: item.name,
        city: item.city,
        date: displayDate,
        countdownSummary: "距离开赛 已开始",
        weeksBadgeText: "已开赛",
      };
    }
    return {
      id: item.id,
      name: item.name,
      city: item.city,
      date: displayDate,
      countdownSummary: `距离开赛 ${item.countdownDays}天${item.countdownHours}小时${item.countdownMinutes}分`,
      weeksBadgeText: `约 ${item.trainingWeeks} 周`,
    };
  });
}

function buildTaperReminder(targetRaces) {
  const candidates = (targetRaces || [])
    .filter(
      (item) =>
        item &&
        item.countdown &&
        !item.countdown.isUnknown &&
        !item.countdown.isOver &&
        Number.isFinite(Number(item.countdownDays)) &&
        Number(item.countdownDays) <= 21
    )
    .sort((a, b) => Number(a.countdown.totalMinutes || 0) - Number(b.countdown.totalMinutes || 0));

  const race = candidates[0];
  if (!race) {
    return {
      showTaperReminder: false,
      taperReminderText: "",
      taperReminderRaceName: "",
    };
  }

  return {
    showTaperReminder: true,
    taperReminderRaceName: race.name || "目标赛事",
    taperReminderText: `${race.countdownDays}天${race.countdownHours}小时${race.countdownMinutes}分后开赛，建议开始“减总量、保强度、保频率”的赛前减量。`,
  };
}

Page({
  data: {
    heroMainText: "--",
    heroSubText: "请先在计划页选择训练计划",
    heroWeekText: "--",
    heroDoneText: "--",
    targetRaceMetricText: "未设置",
    targetRaces: [],
    hasTargetRaces: false,
    todayTask: null,
    hasTodaySession: false,
    hasTodayMessage: false,
    todaySessionTypeText: "",
    todaySessionDescText: "",
    todayDistanceText: "--",
    todayPaceText: "--",
    todayCheckinButtonText: "完成打卡",
    weather: null,
    weatherRiskTagText: "天气加载中",
    weatherSourceText: "正在获取天气数据...",
    showTaperReminder: false,
    taperReminderText: "",
    taperReminderRaceName: "",
  },

  onShow() {
    this.syncTabBarSelected(0);
    this.refreshData();
    this.startWeatherAutoRefresh();
  },

  onHide() {
    this.stopWeatherAutoRefresh();
  },

  onUnload() {
    this.stopWeatherAutoRefresh();
  },

  refreshData() {
    const todayTask = planService.getTodayTask();
    const targetRaces = raceService.listTargetRaces();
    const fallbackWeather = weatherService.getFallbackWeather();
    const planConfig = planService.getUserPlanConfig();
    const completion =
      planConfig && planConfig.templateName
        ? planService.getCompletionStats(planConfig.templateName, planConfig.startDate)
        : null;

    const heroMainText = completion ? `${completion.percent}%` : "--";
    const heroSubText = planConfig ? `当前计划 ${planConfig.templateName}` : "请先在计划页选择训练计划";
    const heroWeekText = todayTask && todayTask.week ? `第${todayTask.week}周` : "未开训";
    const heroDoneText = completion ? `${completion.completed}/${completion.total}` : "--";

    if (!this.lastSuccessLocation) {
      this.lastSuccessLocation = loadLastWeatherLocation();
    }

    this.setData(
      Object.assign({}, this.buildHomeViewData(todayTask, targetRaces), {
        weather: fallbackWeather,
        heroMainText,
        heroSubText,
        heroWeekText,
        heroDoneText,
        weatherRiskTagText: "天气加载中",
        weatherSourceText: "正在获取当前位置天气...",
      })
    );

    this.refreshWeather();
  },

  startWeatherAutoRefresh() {
    this.stopWeatherAutoRefresh();
    this.weatherTimer = setInterval(() => {
      this.refreshWeather();
    }, 180000);
  },

  stopWeatherAutoRefresh() {
    if (this.weatherTimer) {
      clearInterval(this.weatherTimer);
      this.weatherTimer = null;
    }
  },

  refreshWeather() {
    if (this.locationTimeoutBackoffUntil && Date.now() < this.locationTimeoutBackoffUntil && this.lastSuccessLocation) {
      weatherService
        .fetchWeather(this.lastSuccessLocation)
        .then((weather) => {
          this.setData({
            weather,
            weatherRiskTagText: weather.riskTag || "天气提醒",
            weatherSourceText: "实时天气（最近位置）",
          });
        })
        .catch((error) => {
          const fallbackWeather = weatherService.getFallbackWeather();
          console.error("weather fetch fail (cached location):", error);
          this.setData({
            weather: Object.assign({}, fallbackWeather, {
              city: "最近位置",
            }),
            weatherRiskTagText: fallbackWeather.riskTag || "离线天气",
            weatherSourceText: resolveWeatherSourceText(error, true),
          });
        });
      return;
    }

    let hasLocationThisRound = false;
    this.getCurrentLocation()
      .then((location) => {
        if (location) {
          hasLocationThisRound = true;
          this.lastSuccessLocation = location;
          return weatherService.fetchWeather(location);
        }
        if (this.lastSuccessLocation) {
          hasLocationThisRound = true;
          return weatherService.fetchWeather(this.lastSuccessLocation).then((weather) =>
            Object.assign({}, weather, {
              city: weather.city || "最近位置",
              source: "实时天气（最近位置）",
            })
          );
        }
        return Promise.reject(new Error("NO_LOCATION"));
      })
      .then((weather) => {
        this.setData({
          weather,
          weatherRiskTagText: weather.riskTag || "天气提醒",
          weatherSourceText: weather.source || "实时天气",
        });
      })
      .catch((error) => {
        console.error("weather fetch fail:", error);
        const fallbackWeather = weatherService.getFallbackWeather();
        this.setData({
          weather: Object.assign({}, fallbackWeather, {
            city: hasLocationThisRound ? "当前位置" : "定位失败",
          }),
          weatherRiskTagText: fallbackWeather.riskTag || "离线天气",
          weatherSourceText: resolveWeatherSourceText(error, hasLocationThisRound),
        });
      });
  },

  getCurrentLocation() {
    return new Promise((resolve) => {
      const tryGetLocation = (timeoutMs, retryLeft) => {
        wx.getLocation({
          type: "gcj02",
          isHighAccuracy: true,
          highAccuracyExpireTime: timeoutMs,
          timeout: timeoutMs,
          success: (res) => {
            this.locationTimeoutBackoffUntil = 0;
            const location = {
              latitude: res.latitude,
              longitude: res.longitude,
            };
            saveLastWeatherLocation(location);
            resolve(location);
          },
          fail: (err) => {
            const errMsg = String((err && err.errMsg) || "");
            console.error("getLocation fail:", err);

            if (
              !this.locationAuthPrompted &&
              (errMsg.includes("auth deny") || errMsg.includes("auth denied") || errMsg.includes("authorize"))
            ) {
              this.locationAuthPrompted = true;
              wx.showModal({
                title: "需要定位权限",
                content: "开启定位后，天气会自动切换为你所在城市。",
                confirmText: "去开启",
                success: (modalRes) => {
                  if (!modalRes.confirm) {
                    resolve(null);
                    return;
                  }
                  wx.openSetting({
                    success: (settingRes) => {
                      if (settingRes.authSetting && settingRes.authSetting["scope.userLocation"]) {
                        this.refreshWeather();
                        resolve(null);
                        return;
                      }
                      resolve(null);
                    },
                    fail: () => resolve(null),
                  });
                },
              });
              return;
            }

            if (retryLeft > 0 && errMsg.toLowerCase().includes("timeout")) {
              tryGetLocation(timeoutMs + 3000, retryLeft - 1);
              return;
            }
            if (errMsg.toLowerCase().includes("timeout")) {
              this.locationTimeoutBackoffUntil = Date.now() + LOCATION_TIMEOUT_COOLDOWN_MS;
            }
            resolve(null);
          },
        });
      };

      tryGetLocation(9000, 1);
    });
  },

  toggleTodayTask() {
    const todayTask = this.data.todayTask;
    if (!todayTask || !todayTask.week || !todayTask.dayIndex) {
      return;
    }
    const result = planService.toggleCompleted(todayTask.week, todayTask.dayIndex);
    if (!result || !result.ok) {
      if (result && result.reason === "FUTURE_SESSION") {
        wx.showToast({
          title: "未到训练日期，暂不能打卡",
          icon: "none",
        });
      }
      return;
    }
    this.refreshData();
  },

  goToPlan() {
    wx.switchTab({
      url: "/pages/plan/index",
    });
  },

  goToRace() {
    wx.switchTab({
      url: "/pages/race/index",
    });
  },

  goToTaperGuide() {
    wx.switchTab({
      url: "/pages/plan/index",
    });
  },

  syncTabBarSelected(selected) {
    if (typeof this.getTabBar !== "function") {
      return;
    }
    const tabBar = this.getTabBar();
    if (tabBar && typeof tabBar.setData === "function") {
      tabBar.setData({ selected });
    }
  },

  buildHomeViewData(todayTask, targetRaces) {
    const hasTodaySession = !!(todayTask && todayTask.session);
    const hasTodayMessage = !!(todayTask && todayTask.message);
    const session = hasTodaySession ? todayTask.session : {};
    const hasTargetRaces = (targetRaces || []).length > 0;
    const taperReminder = buildTaperReminder(targetRaces);

    return {
      todayTask,
      hasTodaySession,
      hasTodayMessage,
      todaySessionTypeText: (session && session.workout_type) || "恢复训练",
      todaySessionDescText:
        (session && (session.description || session.segment)) || "按计划完成基础训练",
      todayDistanceText:
        session && session.distance_km !== undefined && session.distance_km !== null
          ? `${session.distance_km} km`
          : "无需里程",
      todayPaceText: (session && session.pace) || "--",
      todayCheckinButtonText: session && session.completed ? "取消打卡" : "完成打卡",
      targetRaceMetricText: hasTargetRaces ? `${targetRaces.length}场` : "未设置",
      targetRaces: buildTargetRaceCards(targetRaces),
      hasTargetRaces,
      showTaperReminder: taperReminder.showTaperReminder,
      taperReminderText: taperReminder.taperReminderText,
      taperReminderRaceName: taperReminder.taperReminderRaceName,
    };
  },
});
