const weatherProvider = require("../config/weather-provider");

const AMAP_KEY = String((weatherProvider && weatherProvider.amapKey) || "").trim();
const LAST_AMAP_GEO_KEY = "last_amap_geo";

function request(url, data, timeout = 8000) {
  return new Promise((resolve, reject) => {
    wx.request({
      url,
      data,
      timeout,
      success: (res) => {
        if (res && res.statusCode >= 200 && res.statusCode < 300) {
          resolve(res.data);
          return;
        }
        reject(new Error(`HTTP_${(res && res.statusCode) || "UNKNOWN"}`));
      },
      fail: (err) => {
        const errMsg = String((err && err.errMsg) || "REQUEST_FAILED");
        reject(new Error(errMsg));
      },
    });
  });
}

function requestWithRetry(url, data, timeout = 8000) {
  return request(url, data, timeout).catch((error) => {
    const errMsg = String((error && error.message) || "").toLowerCase();
    if (!errMsg.includes("timeout")) {
      throw error;
    }
    return request(url, data, timeout + 3000);
  });
}

function readCachedGeo() {
  try {
    const value = wx.getStorageSync(LAST_AMAP_GEO_KEY);
    if (!value || !value.adcode) {
      return null;
    }
    return {
      adcode: String(value.adcode),
      city: String(value.city || "当前位置"),
      savedAt: Number(value.savedAt || 0),
    };
  } catch (error) {
    return null;
  }
}

function writeCachedGeo(geo) {
  try {
    wx.setStorageSync(LAST_AMAP_GEO_KEY, {
      adcode: String(geo.adcode || ""),
      city: String(geo.city || "当前位置"),
      savedAt: Date.now(),
    });
  } catch (error) {
    // ignore storage error
  }
}

function normalizeCityName(name) {
  return String(name || "").trim();
}

function parseWindPower(value) {
  const raw = String(value || "");
  const numbers = raw.match(/\d+/g);
  if (!numbers || numbers.length === 0) {
    return 0;
  }
  const values = numbers.map((item) => Number(item)).filter((n) => Number.isFinite(n));
  if (values.length === 0) {
    return 0;
  }
  return Math.max.apply(null, values);
}

function resolveWeatherIcon(text) {
  const weatherText = String(text || "");
  if (/雷/.test(weatherText)) {
    return "⛈️";
  }
  if (/雪|冰雹/.test(weatherText)) {
    return "🌨️";
  }
  if (/雨/.test(weatherText)) {
    return "🌧️";
  }
  if (/雾|霾|扬沙|浮尘/.test(weatherText)) {
    return "🌫️";
  }
  if (/晴/.test(weatherText)) {
    return "☀️";
  }
  if (/多云|阴/.test(weatherText)) {
    return "☁️";
  }
  return "🌤️";
}

function buildAdvice(live) {
  const temperature = Number(live.temperature || 0);
  const humidity = Number(live.humidity || 0);
  const windPower = parseWindPower(live.windpower);
  const weatherText = String(live.weather || "");

  const isThunder = /雷/.test(weatherText);
  const isSnow = /雪|冰雹/.test(weatherText);
  const isRain = /雨/.test(weatherText);
  const isFog = /雾|霾|扬沙|浮尘/.test(weatherText);
  const isHot = temperature >= 31;
  const isVeryHot = temperature >= 34;
  const isHumidHeatHigh = humidity >= 85 && temperature >= 30;
  const isHumidHeatMedium = humidity >= 78 && temperature >= 27;
  const isCold = temperature <= 3;
  const isVeryCold = temperature <= -1;
  const isWindy = windPower >= 6;

  if (isThunder) {
    return { riskLevel: "high", riskTag: "雷雨预警", tip: "有雷雨风险，建议改为室内训练，避免空旷区域。" };
  }
  if (isVeryHot || isHumidHeatHigh) {
    return {
      riskLevel: "high",
      riskTag: "高温闷热预警",
      tip: "高温叠加高湿，体感负担明显上升，建议降低强度、缩短时长并及时补水补电解质。",
    };
  }
  if (isHot || isHumidHeatMedium) {
    return {
      riskLevel: "medium",
      riskTag: "闷热提醒",
      tip: "湿度较高会放大跑步体感负荷，建议控速训练，优先清晨/夜间时段并增加补水。",
    };
  }
  if (isVeryCold) {
    return { riskLevel: "high", riskTag: "低温提醒", tip: "天气寒冷，建议延长热身并做好防风保暖。" };
  }
  if (isCold) {
    return { riskLevel: "medium", riskTag: "低温注意", tip: "天气偏冷，建议穿分层速干衣物，训练后及时更换。" };
  }
  if (isSnow) {
    return { riskLevel: "high", riskTag: "雨雪提醒", tip: "路面湿滑，建议降低配速并减少急停急转。" };
  }
  if (isRain) {
    return { riskLevel: "medium", riskTag: "雨天提醒", tip: "有降水风险，户外运动请注意防滑，必要时改为室内训练。" };
  }
  if (isFog) {
    return { riskLevel: "medium", riskTag: "能见度提醒", tip: "能见度一般，建议选择熟悉路线并注意交通安全。" };
  }
  if (isWindy) {
    return { riskLevel: "medium", riskTag: "大风提醒", tip: "风力较大，建议选择避风路线并关注体感强度。" };
  }
  return { riskLevel: "low", riskTag: "适宜跑步", tip: "天气条件不错，适合户外跑步，注意按计划控速。" };
}

function normalizeWeatherPayload(live, city) {
  const advice = buildAdvice(live || {});
  const weatherText = String((live && live.weather) || "未知");
  const temperature = Math.round(Number((live && live.temperature) || 0));
  const humidity = Math.round(Number((live && live.humidity) || 0));
  const windSpeed = parseWindPower(live && live.windpower);
  return {
    city: normalizeCityName(city) || "当前位置",
    temperature,
    apparentTemperature: temperature,
    humidity,
    weatherText,
    weatherIcon: resolveWeatherIcon(weatherText),
    windSpeed,
    precipitation: 0,
    riskLevel: advice.riskLevel,
    riskTag: advice.riskTag,
    tip: advice.tip,
    source: "高德天气",
  };
}

function ensureAmapSuccess(data, scene) {
  if (!data || String(data.status) !== "1") {
    const info = data && (data.info || data.infocode || "UNKNOWN");
    throw new Error(`AMAP_${scene}_FAILED_${info}`);
  }
}

function fetchCityAndAdcode(latitude, longitude) {
  return requestWithRetry(
    "https://restapi.amap.com/v3/geocode/regeo",
    {
      key: AMAP_KEY,
      location: `${longitude},${latitude}`,
      extensions: "base",
      output: "JSON",
      roadlevel: 0,
      radius: 1000,
    },
    8000
  ).then((data) => {
    ensureAmapSuccess(data, "REGEO");
    const comp = (data && data.regeocode && data.regeocode.addressComponent) || {};
    const cityField = comp.city;
    const cityFromField = Array.isArray(cityField) ? cityField[0] : cityField;
    const city = cityFromField || comp.district || comp.province || "";
    const adcode = String(comp.adcode || "").trim();
    if (!adcode) {
      throw new Error("AMAP_REGEO_NO_ADCODE");
    }
    return {
      city: normalizeCityName(city),
      adcode,
    };
  });
}

function fetchLiveWeather(adcode) {
  return requestWithRetry(
    "https://restapi.amap.com/v3/weather/weatherInfo",
    {
      key: AMAP_KEY,
      city: adcode,
      extensions: "base",
      output: "JSON",
    },
    8000
  ).then((data) => {
    ensureAmapSuccess(data, "WEATHER");
    const lives = (data && data.lives) || [];
    const live = lives[0];
    if (!live) {
      throw new Error("AMAP_WEATHER_EMPTY");
    }
    return live;
  });
}

function fetchWeather(location) {
  if (!location || !location.latitude || !location.longitude) {
    return Promise.reject(new Error("NO_LOCATION"));
  }
  if (!AMAP_KEY) {
    return Promise.reject(new Error("AMAP_KEY_MISSING"));
  }

  const latitude = Number(location.latitude);
  const longitude = Number(location.longitude);
  const cachedGeo = readCachedGeo();
  if (cachedGeo && cachedGeo.adcode) {
    return fetchLiveWeather(cachedGeo.adcode)
      .then((live) => normalizeWeatherPayload(live, cachedGeo.city))
      .catch(() =>
        fetchCityAndAdcode(latitude, longitude).then((geo) => {
          writeCachedGeo(geo);
          return fetchLiveWeather(geo.adcode).then((live) => normalizeWeatherPayload(live, geo.city));
        })
      );
  }

  return fetchCityAndAdcode(latitude, longitude).then((geo) => {
    writeCachedGeo(geo);
    return fetchLiveWeather(geo.adcode).then((live) => normalizeWeatherPayload(live, geo.city));
  });
}

function getFallbackWeather() {
  return {
    city: "当前位置",
    temperature: 30,
    apparentTemperature: 32,
    humidity: 70,
    weatherText: "多云",
    weatherIcon: "⛅",
    windSpeed: 2,
    precipitation: 0,
    riskLevel: "medium",
    riskTag: "天气加载中",
    tip: "天气数据暂不可用，请稍后刷新重试。",
    source: "离线天气",
  };
}

module.exports = {
  fetchWeather,
  getFallbackWeather,
};
