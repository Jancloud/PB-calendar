# 跑友备赛助手（微信小程序 MVP）

个人开发版半马/全马备赛小程序，按 PRD V1.0 落地了核心闭环：

- 训练计划：支持导入你的 Excel 模板，选择模板并按日打卡
- 赛事信息：赛事列表、目标赛事、倒计时
- 天气插件：按当前位置获取天气并输出训练提示

## 目录结构

```text
marathon-miniapp/
├─ app.js
├─ app.json
├─ app.wxss
├─ data/
│  ├─ training_plans.json
│  └─ races.js
├─ pages/
│  ├─ home/
│  ├─ plan/
│  ├─ race/
│  ├─ about/
│  └─ profile/
├─ services/
│  ├─ plan.js
│  ├─ race.js
│  └─ weather.js
└─ utils/
   ├─ date.js
   ├─ format.js
   └─ storage.js
```

## 运行方式

1. 打开微信开发者工具
2. 选择导入项目，目录指向 `C:\AIcode\marathon-miniapp`
3. `appid` 可先用测试号（当前 `project.config.json` 为 `touristappid`）
4. 在开发者工具中开启“不校验合法域名”进行本地调试

## 训练计划更新流程

1. 修改源 Excel：`C:\AIcode\全马训练计划_20w.xlsx`
2. 一键同步（推荐）：

```powershell
C:\Users\Jan\AppData\Local\Programs\Python\Python314\python.exe `
  C:\AIcode\scripts\sync_training_plan_to_miniapp.py `
  --excel C:\AIcode\全马训练计划_20w.xlsx `
  --out-dir C:\AIcode\output `
  --miniapp-dir C:\AIcode\marathon-miniapp
```

3. 若只想单独导出中间文件，也可执行导入脚本：

```powershell
C:\Users\Jan\AppData\Local\Programs\Python\Python314\python.exe `
  C:\AIcode\scripts\import_training_plan.py `
  --input C:\AIcode\全马训练计划_20w.xlsx `
  --out-dir C:\AIcode\output
```

## 下一步建议

- 接入微信云开发，把本地 `storage` 迁移到云数据库
- 增加分享海报生成功能（朋友圈传播）
