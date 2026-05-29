const planService = require("../../services/plan");
const raceService = require("../../services/race");
const { clearAllAppData } = require("../../utils/storage");

Page({
  data: {
    planName: "未设置",
    planStartDate: "--",
    completionText: "--",
    completedDaysText: "--",
    targetRaceCountText: "0场",
  },

  onShow() {
    this.syncTabBarSelected(3);
    this.refreshProfileData();
  },

  refreshProfileData() {
    const plan = planService.getUserPlanConfig();
    const completion =
      plan && plan.templateName ? planService.getCompletionStats(plan.templateName, plan.startDate) : null;
    const targetRaces = raceService.listTargetRaces();

    this.setData({
      planName: (plan && plan.templateName) || "未设置",
      planStartDate: (plan && plan.startDate) || "--",
      completionText: completion ? `${completion.percent}%` : "--",
      completedDaysText: completion ? `${completion.completed}/${completion.total}` : "--",
      targetRaceCountText: `${(targetRaces || []).length}场`,
    });
  },

  goToAbout() {
    wx.navigateTo({
      url: "/pages/about/index",
    });
  },

  resetAll() {
    wx.showModal({
      title: "重置数据",
      content: "将清空训练计划进度与目标赛事。",
      success: (res) => {
        if (res.confirm) {
          clearAllAppData();
          this.refreshProfileData();
        }
      },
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
