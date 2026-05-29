const raceService = require("../../services/race");
const UNKNOWN_MONTH_KEY = "__unknown";

function pad(value) {
  return String(value).padStart(2, "0");
}

function parseDate(dateStr) {
  const parts = String(dateStr || "").split("-");
  if (parts.length !== 3) {
    return null;
  }
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!year || !month || !day) {
    return null;
  }
  return new Date(year, month - 1, day);
}

function monthKey(dateStr) {
  const date = parseDate(dateStr);
  if (!date) {
    return UNKNOWN_MONTH_KEY;
  }
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
}

function buildMonthOptions(races) {
  const map = {};
  (races || []).forEach((item) => {
    const key = monthKey(item.date);
    if (key) {
      map[key] = true;
    }
  });
  return Object.keys(map)
    .sort((a, b) => {
      if (a === UNKNOWN_MONTH_KEY) {
        return 1;
      }
      if (b === UNKNOWN_MONTH_KEY) {
        return -1;
      }
      return a.localeCompare(b);
    })
    .map((key) => {
      if (key === UNKNOWN_MONTH_KEY) {
        return {
          key,
          label: "待定",
        };
      }
      return {
        key,
        label: `${key.split("-")[0]}/${key.split("-")[1]}`,
      };
    });
}

function buildCalendarCells(month, racesInMonth) {
  if (!month || month === UNKNOWN_MONTH_KEY) {
    return [];
  }
  const year = Number(month.split("-")[0]);
  const monthNo = Number(month.split("-")[1]);
  if (!year || !monthNo) {
    return [];
  }

  const firstDay = new Date(year, monthNo - 1, 1).getDay();
  const prefix = (firstDay + 6) % 7;
  const daysInMonth = new Date(year, monthNo, 0).getDate();
  const raceCounter = {};

  (racesInMonth || []).forEach((item) => {
    const date = parseDate(item.date);
    if (!date) {
      return;
    }
    const day = date.getDate();
    raceCounter[day] = (raceCounter[day] || 0) + 1;
  });

  const cells = [];
  for (let index = 0; index < prefix; index += 1) {
    cells.push({
      day: "",
      count: 0,
      empty: true,
      highlight: false,
    });
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const count = raceCounter[day] || 0;
    cells.push({
      day: String(day),
      count,
      empty: false,
      highlight: count > 0,
    });
  }

  while (cells.length < 42) {
    cells.push({
      day: "",
      count: 0,
      empty: true,
      highlight: false,
    });
  }

  return cells;
}

function keywordMatched(race, keyword) {
  if (!keyword) {
    return true;
  }
  const haystack = [
    race.name,
    race.displayDate,
    race.date,
    race.rawDateText,
    race.city,
    race.province,
    race.distance,
    race.level,
    race.registrationStatus,
    race.dateStatus,
    race.sourceName,
    race.sourceUrl,
    race.intro,
    (race.tags || []).join(" "),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return haystack.includes(keyword.toLowerCase());
}

function findIndex(options, value) {
  const index = (options || []).findIndex((item) => item === value);
  return index >= 0 ? index : 0;
}

function ensureOption(options, value) {
  if ((options || []).includes(value)) {
    return value;
  }
  return (options || [])[0] || "全部";
}

function withRaceSelection(races, targetIds) {
  const selectedMap = (targetIds || []).reduce((map, id) => {
    map[id] = true;
    return map;
  }, {});
  return (races || []).map((item) =>
    Object.assign({}, item, {
      isTarget: !!selectedMap[item.id],
    })
  );
}

Page({
  data: {
    allRaces: [],
    targetRaces: [],
    totalMatchedCount: 0,
    unverifiedCount: 0,
    officialMissingSourceCount: 0,
    withSourceCount: 0,

    months: [],
    activeMonth: "",
    activeMonthLabel: "",
    filteredRaces: [],
    calendarCells: [],
    showCalendar: false,
    weekLabels: ["一", "二", "三", "四", "五", "六", "日"],

    keyword: "",
    distanceOptions: ["全部"],
    statusOptions: ["全部"],
    cityOptions: ["全部"],
    levelOptions: ["全部"],
    dateStatusOptions: ["全部"],

    selectedDistance: "全部",
    selectedStatus: "全部",
    selectedCity: "全部",
    selectedLevel: "全部",
    selectedDateStatus: "全部",

    distanceIndex: 0,
    statusIndex: 0,
    cityIndex: 0,
    levelIndex: 0,
    dateStatusIndex: 0,
  },

  onShow() {
    this.syncTabBarSelected(2);
    this.loadData();
  },

  loadData() {
    const races = raceService.listRaces();
    const targetRaces = raceService.listTargetRaces();
    const targetIds = raceService.getTargetRaceIds();
    const options = raceService.listFilterOptions(races);

    const selectedDistance = ensureOption(options.distanceOptions, this.data.selectedDistance);
    const selectedStatus = ensureOption(options.statusOptions, this.data.selectedStatus);
    const selectedCity = ensureOption(options.cityOptions, this.data.selectedCity);
    const selectedLevel = ensureOption(options.levelOptions, this.data.selectedLevel);
    const selectedDateStatus = ensureOption(options.dateStatusOptions, this.data.selectedDateStatus);

    this.setData(
      {
        allRaces: withRaceSelection(races, targetIds),
        targetRaces,
        distanceOptions: options.distanceOptions,
        statusOptions: options.statusOptions,
        cityOptions: options.cityOptions,
        levelOptions: options.levelOptions,
        dateStatusOptions: options.dateStatusOptions,
        selectedDistance,
        selectedStatus,
        selectedCity,
        selectedLevel,
        selectedDateStatus,
        distanceIndex: findIndex(options.distanceOptions, selectedDistance),
        statusIndex: findIndex(options.statusOptions, selectedStatus),
        cityIndex: findIndex(options.cityOptions, selectedCity),
        levelIndex: findIndex(options.levelOptions, selectedLevel),
        dateStatusIndex: findIndex(options.dateStatusOptions, selectedDateStatus),
      },
      () => {
        this.refreshView();
      }
    );
  },

  onKeywordInput(event) {
    this.setData(
      {
        keyword: (event.detail.value || "").trim(),
      },
      () => this.refreshView()
    );
  },

  onDistanceChange(event) {
    const index = Number(event.detail.value || 0);
    const value = this.data.distanceOptions[index] || "全部";
    this.setData(
      {
        distanceIndex: index,
        selectedDistance: value,
      },
      () => this.refreshView()
    );
  },

  onStatusChange(event) {
    const index = Number(event.detail.value || 0);
    const value = this.data.statusOptions[index] || "全部";
    this.setData(
      {
        statusIndex: index,
        selectedStatus: value,
      },
      () => this.refreshView()
    );
  },

  onCityChange(event) {
    const index = Number(event.detail.value || 0);
    const value = this.data.cityOptions[index] || "全部";
    this.setData(
      {
        cityIndex: index,
        selectedCity: value,
      },
      () => this.refreshView()
    );
  },

  onLevelChange(event) {
    const index = Number(event.detail.value || 0);
    const value = this.data.levelOptions[index] || "全部";
    this.setData(
      {
        levelIndex: index,
        selectedLevel: value,
      },
      () => this.refreshView()
    );
  },

  onDateStatusChange(event) {
    const index = Number(event.detail.value || 0);
    const value = this.data.dateStatusOptions[index] || "全部";
    this.setData(
      {
        dateStatusIndex: index,
        selectedDateStatus: value,
      },
      () => this.refreshView()
    );
  },

  onResetFilters() {
    this.setData(
      {
        keyword: "",
        selectedDistance: "全部",
        selectedStatus: "全部",
        selectedCity: "全部",
        selectedLevel: "全部",
        selectedDateStatus: "全部",
        distanceIndex: 0,
        statusIndex: 0,
        cityIndex: 0,
        levelIndex: 0,
        dateStatusIndex: 0,
      },
      () => this.refreshView()
    );
  },

  onMonthTap(event) {
    const month = event.currentTarget.dataset.month;
    this.setData(
      {
        activeMonth: month,
      },
      () => this.refreshView()
    );
  },

  refreshView() {
    const criteriaMatchedRaces = this.applyFilters(this.data.allRaces || []);
    const months = buildMonthOptions(criteriaMatchedRaces);
    const activeMonth = this.resolveActiveMonth(months, this.data.activeMonth);
    const monthInfo = (months || []).find((item) => item.key === activeMonth);
    const filteredRaces = (criteriaMatchedRaces || []).filter((item) => monthKey(item.date) === activeMonth);
    const calendarCells = buildCalendarCells(activeMonth, filteredRaces);
    const showCalendar = !!activeMonth && activeMonth !== UNKNOWN_MONTH_KEY;
    const summary = raceService.summarizeRaces(criteriaMatchedRaces);

    this.setData({
      totalMatchedCount: criteriaMatchedRaces.length,
      months,
      activeMonth,
      activeMonthLabel: monthInfo ? monthInfo.label : "--",
      filteredRaces,
      calendarCells,
      showCalendar,
      unverifiedCount: summary.unverifiedCount,
      officialMissingSourceCount: summary.officialMissingSourceCount,
      withSourceCount: summary.withSourceCount,
      distanceIndex: findIndex(this.data.distanceOptions, this.data.selectedDistance),
      statusIndex: findIndex(this.data.statusOptions, this.data.selectedStatus),
      cityIndex: findIndex(this.data.cityOptions, this.data.selectedCity),
      levelIndex: findIndex(this.data.levelOptions, this.data.selectedLevel),
      dateStatusIndex: findIndex(this.data.dateStatusOptions, this.data.selectedDateStatus),
    });
  },

  resolveActiveMonth(months, preferredMonth) {
    if (!months || months.length === 0) {
      return "";
    }
    if (preferredMonth && months.some((item) => item.key === preferredMonth)) {
      return preferredMonth;
    }
    const today = new Date();
    const currentKey = `${today.getFullYear()}-${pad(today.getMonth() + 1)}`;
    const currentMatch = months.find((item) => item.key === currentKey);
    if (currentMatch) {
      return currentMatch.key;
    }
    return months[0].key;
  },

  applyFilters(races) {
    const keyword = this.data.keyword || "";
    const selectedDistance = this.data.selectedDistance || "全部";
    const selectedStatus = this.data.selectedStatus || "全部";
    const selectedCity = this.data.selectedCity || "全部";
    const selectedLevel = this.data.selectedLevel || "全部";
    const selectedDateStatus = this.data.selectedDateStatus || "全部";

    return (races || []).filter((item) => {
      if (!keywordMatched(item, keyword)) {
        return false;
      }
      if (selectedDistance !== "全部" && item.distance !== selectedDistance) {
        return false;
      }
      if (selectedStatus !== "全部" && item.registrationStatus !== selectedStatus) {
        return false;
      }
      if (selectedCity !== "全部" && item.city !== selectedCity) {
        return false;
      }
      if (selectedLevel !== "全部" && item.level !== selectedLevel) {
        return false;
      }
      if (selectedDateStatus !== "全部" && item.dateStatus !== selectedDateStatus) {
        return false;
      }
      return true;
    });
  },

  toggleTarget(event) {
    const id = event.currentTarget.dataset.id;
    const added = raceService.toggleTargetRace(id);
    this.loadData();
    wx.showToast({
      title: added ? "已加入目标赛事" : "已移除目标赛事",
      icon: "none",
    });
  },

  removeTarget(event) {
    const id = event.currentTarget.dataset.id;
    raceService.removeTargetRace(id);
    this.loadData();
    wx.showToast({
      title: "已移除目标赛事",
      icon: "none",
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
});
