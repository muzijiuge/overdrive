# 资源来源与授权记录

| 资源 | 来源、许可与去向 |
|---|---|
| 六车比例校准 | 在项目脚本中按车型重采样原有四视图，调用随仓库保留的 MIT 切片器。尾翼支架、端板由程序生成。[校准对照](screenshots/vehicles-calibration.png) 使用本地 Chrome 和已有 Fusion Pixel 字库。未引入第三方模型或贴图。 |
| 四视图转换、Viewer 和辅助脚本 | [Daniel White / sprite-stacking](https://github.com/danielwh2/sprite-stacking/tree/4293acec55c96c79c74c641f3bde5e8e6d07bf4c)，MIT，Copyright © 2026 Daniel White。保存上游目录和 [LICENSE](tools/sprite-stacking/LICENSE)。使用该工具生成本项目切片。上游演示车、演示场景不作为游戏资产发布。 |
| Fusion Pixel 12px proportional 简体中文 | [TakWolf 2026.11.10 发行版](https://github.com/TakWolf/fusion-pixel-font/releases/tag/2026.11.10)，取 TTF WOFF2 包内 zh_hans 文件，未改字形，文件名改为 fusion.woff2。实际发行包附 SIL OFL 1.1，保留 [OFL](apps/client/public/fonts/OFL.txt) 和 [上游字库声明](apps/client/public/fonts/LICENSES)。随游戏本地部署，禁止单独售卖字库。 |
| 滨水与广场 | 七类新增实体、植被和波纹由项目代码生成，沿用仓库所附 Fusion Pixel。waterfront-compare.png 和 waterfront-turn.png 为本地 Chrome 渲染与对照。没有新引入第三方模型、字体或贴图。 |
| 立体街具和中文招牌 | 项目内用程序生成 15 类像素实体。文字使用已有 Fusion Pixel 字库，字形文件未改动。street-compare.png 和 street-models.png 为本地 Chrome 渲染对照与模型预览。未引入第三方素材或库。 |
| 中央广场电台牌 | 现有 Canvas 绘制代码和本地 Fusion Pixel 字体。city-radio.png 为本项目 Chrome 预览，使用合成赛事数据。未引入外部素材。 |
| 0.4.0 潮声海岸 | 灯塔、起重机、斜拉桥塔、广场双环、海棠里牌楼、滨海绿化、路面纹理、套件界面由本项目代码绘制，匾额仍用本地 Fusion Pixel。没有增加外部图库、地图数据或字体。对比图使用 0.3 和 0.4 的本地浏览器截图。 |
| 0.3.0 城市增补 | 本仓库程序化绘制的店招、街区立面、屋顶机房、港区标线、警车涂装和五档通缉像素图标。未新增第三方贴图、音源或运行时依赖。对比图取自两版本机 Chrome 截图，文字沿用仓库所附字库。 |
| 车辆 | 六组四视图由本次 imagegen 按原创无品牌设计生成。图像与条带位于 assets/vehicles。原始模型未使用现成游戏车图、厂商车标或真实厂商品牌。每车经雕刻并按实际世界尺寸校准。未做面向发行市场的外观近似、名称或商标检索。 |
| 0.2 街景与动态效果 | 项目新增自行车、摊位、线杆、花箱、渔船、航标、车轮投影、灯光和轨迹的绘制代码，沿用既有车辆源图和字体。没有新增外部图库或音乐。 |
| 城市和界面 | 项目内编写的像素绘制代码、街道图、建筑立面、标牌、天气、HUD、图标及排版。使用上述像素字体。无第三方贴图库。 |
| 声音 | Web Audio 原创振荡器、噪声、节拍及和弦音序。未引用外部录音或商业歌曲。 |
| 运行依赖 | 版本见 package-lock.json，依赖许可原文由 tools/licenses.mjs 从本机 npm 包汇总到 [NOTICES](apps/client/public/NOTICES.txt)，执行 npm ci 后可重新生成。 |

抖音短链接未能打开，未下载视频、提取画面或采样音频。上游 MIT 与字体 OFL 仅适用于相应内容。项目其余源码和原创资产未主动对外授予开源许可证。本清单记录开发时掌握的材料，发行前仍须核查名称、标志、车型外观及发布渠道的要求。
