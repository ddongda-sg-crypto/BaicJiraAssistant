# BaicJiraAssistant

一个基于 Chrome Manifest V3 的浏览器插件。

## 功能

- 在 Jira (`https://jira.baictech.com/browse/...`) 或 Redmine (`http://redmine2.adayotsp.com:1889/issues/...`) 页面右击，点击 `BaicJiraAssistant`。
- 插件会展示当前页面中可下载的日志/视频相关链接。
- 列表默认全选，可手动取消勾选。
- 支持设置下载子目录（相对系统“下载”目录，兼容 macOS/Windows）。
- 未设置下载子目录时，默认直接使用系统“下载”目录（macOS/Windows）。
- 点击下载后按目录结构保存：`<下载子目录>/MMDD/<编号_标题>/文件名`。
- 文件夹名称中的非法字符会自动替换为 `_`。

示例：

- `BaicJiraAssistant/0310/N80KSICC-2536_【备忘录】已到达触发提示时间时，未触发备忘录提示/xxx.log`

## 本地加载

1. 打开 Chrome，访问 `chrome://extensions/`
2. 开启右上角“开发者模式”
3. 点击“加载已解压的扩展程序”
4. 选择当前目录下的 `BaicJiraAssistant` 文件夹

## 说明

- 浏览器扩展无法直接写入任意绝对路径；`chrome.downloads` 仅支持相对“下载”目录的路径。
- 如果你希望“指定目录”，请在页面中填写下载子目录（可多级，如 `teamA/jira`）。

## 文件结构

- `manifest.json`：扩展配置
- `background.js`：右键菜单与页面校验
- `picker.html` / `picker.js` / `styles.css`：可下载项展示与下载逻辑