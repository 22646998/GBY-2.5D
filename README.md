> **建议先安装 [GBY-Plugin Shelf 插件快捷栏](https://github.com/22646998/GBY-Plugin-Shelf/releases/latest)**，方便在 Sketch 画布右侧快速打开和切换已安装的插件。本插件也可单独使用。

# GBY-2.5D · 等轴测投影

选中图层或编组，调整角度和厚度。

**[下载 GBY-2.5D v0.2.8（ZIP）](https://github.com/22646998/GBY-2.5D/releases/download/v0.2.8/GBY-2.5D-0.2.8.zip)**　·　适用于 macOS 上的 Sketch

![GBY-2.5D v0.2.8 · 等轴测投影面板与示例](preview.png)

**支持二次编辑。** 选中由插件生成的投影组，即可在侧栏重新调整投影面、角度和厚度。修改后点击「更新投影」，保留当前摆放位置。

## 安装

1. 下载上方的 ZIP 文件并解压。
2. 双击 `GBY-2.5D.sketchplugin`，在 Sketch 中确认安装。
3. 打开 Sketch 的「插件」菜单，选择「GBY-2.5D」中的「等轴测侧栏」。

选择「插件 → GBY-2.5D → 关闭面板」可关闭这个插件的面板。双箭头可收起面板，其他插件和设计稿保持打开。

## 版本更新

从 v0.2.8 起，Sketch 会根据[版本信息](appcast.json)检查更新，并在有新版时提示安装。使用早期版本的用户，请先手动安装一次本页的 ZIP。

## 使用

1. 在画布中选中图层或编组，选择顶面、左面或右面。
2. 设置角度、旋转方向和厚度，选择生成副本或原位替换。
3. 选中已生成的投影组，可重新调整参数。侧面使用单色填充。

## 从源码构建

插件源码可二次编辑。修改后可自行重新打包。

[main.js](main.js) 负责与 Sketch 通信，[panel.html](panel.html) 是插件界面，[manifest.json](manifest.json) 定义菜单和命令。

下载完整仓库后，在仓库目录下运行以下命令。构建脚本只使用 Python 3 标准库。

```sh
python3 build.py
```

生成的安装包位于 `dist/GBY-2.5D-0.2.8.zip`。

构建时还会生成 dist/appcast.json。发布新版时，先将 ZIP 上传到对应的 GitHub Release，再用构建生成的 JSON 更新仓库根目录的 appcast.json。如果在自己的仓库发布，请同时修改 manifest.json 中的 homepage 和 appcast 地址。
