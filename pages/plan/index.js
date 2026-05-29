const planService = require("../../services/plan");
const { formatDate } = require("../../utils/date");

function parsePositiveNumber(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) {
    return 0;
  }
  return num;
}

function formatKm(value) {
  const rounded = Number(value.toFixed(1));
  return `${rounded}km`;
}

function sumWeekDistanceKm(week) {
  const weeklyKm = parsePositiveNumber(week.weekly_km);
  if (weeklyKm > 0) {
    return weeklyKm;
  }
  const weeklyComputedKm = parsePositiveNumber(week.weekly_km_computed);
  if (weeklyComputedKm > 0) {
    return weeklyComputedKm;
  }
  return (week.sessions || []).reduce((sum, session) => sum + parsePositiveNumber(session.distance_km), 0);
}

Page({
  data: {
    templates: [],
    templateNames: [],
    templateIndex: 0,
    startDate: formatDate(new Date()),
    minStartDate: formatDate(new Date()),
    weeks: [],
    activeWeek: 1,
    completion: null,
    completionBarWidth: "0%",
    activeTemplateName: "",
    weekCountText: "0周",
    doneCountText: "0次",
    totalDistanceText: "0km",
    taperGuideVisible: true,
  },

  onShow() {
    this.syncTabBarSelected(1);
    this.loadPlanData();
  },

  loadPlanData() {
    const templates = planService.getTemplates();
    const config = planService.getUserPlanConfig();
    const templateIndex = Math.max(
      0,
      templates.findIndex((item) => item.name === (config ? config.templateName : ""))
    );
    const selectedTemplate = templates[templateIndex];
    const startDate = (config && config.startDate) || formatDate(new Date());
    const weeks = selectedTemplate ? planService.getWeeksWithStatus(selectedTemplate.name, startDate) : [];
    const displayWeeks = weeks.map((week) =>
      Object.assign({}, week, {
        sessions: (week.sessions || []).map((session) =>
          Object.assign({}, session, {
            distanceText:
              session.distance_km === undefined || session.distance_km === null
                ? "无需里程"
                : `${session.distance_km} km`,
            paceText: session.pace || "--",
          })
        ),
      })
    );
    const completion = selectedTemplate ? planService.getCompletionStats(selectedTemplate.name, startDate) : null;
    const totalDistanceKm = displayWeeks.reduce((sum, week) => sum + sumWeekDistanceKm(week), 0);
    const completionPercent = completion ? completion.percent : 0;

    this.setData({
      templates,
      templateNames: templates.map((item) => item.name),
      templateIndex,
      startDate,
      minStartDate: formatDate(new Date()),
      weeks: displayWeeks,
      completion,
      activeWeek: (displayWeeks[0] && displayWeeks[0].week) || 1,
      completionBarWidth: `${completionPercent}%`,
      activeTemplateName: selectedTemplate ? selectedTemplate.name : "训练计划",
      weekCountText: `${displayWeeks.length}周`,
      doneCountText: `${completion ? completion.completed : 0}次`,
      totalDistanceText: formatKm(totalDistanceKm),
    });
  },

  onTemplateChange(event) {
    const templateIndex = Number(event.detail.value);
    const template = this.data.templates[templateIndex];
    if (!template) {
      return;
    }
    planService.setUserPlanConfig(template.name, this.data.startDate);
    this.loadPlanData();
  },

  onStartDateChange(event) {
    const pickedDate = event.detail.value;
    const today = formatDate(new Date());
    const startDate = pickedDate < today ? today : pickedDate;
    const template = this.data.templates[this.data.templateIndex];
    if (!template) {
      return;
    }
    if (pickedDate < today) {
      wx.showToast({
        title: "起始日期不能早于今天",
        icon: "none",
      });
    }
    planService.setUserPlanConfig(template.name, startDate);
    this.loadPlanData();
  },

  toggleWeek(event) {
    const week = Number(event.currentTarget.dataset.week);
    this.setData({
      activeWeek: this.data.activeWeek === week ? 0 : week,
    });
  },

  toggleSession(event) {
    const week = Number(event.currentTarget.dataset.week);
    const dayIndex = Number(event.currentTarget.dataset.dayindex);
    const result = planService.toggleCompleted(week, dayIndex);
    if (!result || !result.ok) {
      if (result && result.reason === "FUTURE_SESSION") {
        wx.showToast({
          title: "未到训练日期，暂不能打卡",
          icon: "none",
        });
      }
      return;
    }
    this.loadPlanData();
  },

  toggleTaperGuide() {
    this.setData({
      taperGuideVisible: !this.data.taperGuideVisible,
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
