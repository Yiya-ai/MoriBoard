# Excalidraw 源码研读

本地目录 [excalidraw](./excalidraw) 为[官方仓库固定提交](https://github.com/excalidraw/excalidraw/tree/9743fa54f920249a594305c9306e8204b6dbeaf7) 的单层浅克隆。提交日期 2026-12-18，源码包声明版本 0.18.0，具体接口以提交为准。复用源码时保留 [MIT 声明](./excalidraw/LICENSE)，另查素材和字体许可。以下是静态研读，未安装依赖或运行上游应用。

## 从一次拖动追踪到落盘

1. **坐标与手势。** [App.tsx](./excalidraw/packages/excalidraw/components/App.tsx#L7655) 的 handleCanvasPointerDown 进入工具分派。initialPointerDownState（8252 行）把视口坐标转换成场景坐标，记录起点和 originalElements。8059 行起将这次手势上下文传给 move/up 回调。统一换算使不同缩放级别下的笔迹和指针保持对应。
2. **选择与移动。** [App.selectionTool.ts](./excalidraw/packages/excalidraw/components/App.selectionTool.ts#L113) 通过 getElementAtPosition 命中检测，分别处理锁定、组、选区及缩放手柄。994 行计算 snapDraggedElements，辅助线交给 UI，偏移量交给 [dragSelectedElements](./excalidraw/packages/element/src/dragElements.ts#L39)。移动取原始坐标加总位移，吸附优先于对应轴的网格校正，随后更新绑定对象。原型应将导图子树作为一组处理，移动结束后重算关系线，防止父子同时选中时重复移动。
3. **历史。** [App.tsx 第 4520 行](./excalidraw/packages/excalidraw/components/App.tsx#L4520) 将场景及状态交给 [Store.commit](./excalidraw/packages/history/src/store.ts#L141)。IMMEDIATELY 生成持久增量并更新快照，NEVER 更新快照但不记入历史，EVENTUALLY 暂缓推进快照。App 第 3878 行将持久增量送入 [History.record](./excalidraw/packages/history/src/history.ts#L118)，跳过空增量和历史操作本身，压入逆增量。元素变更才清空重做栈。建议一次完整拖动、一次导图重排各提交一笔，缩放和悬停不占撤销栈。
4. **协作。** [宿主 App](./excalidraw/excalidraw-app/App.tsx#L729) 调用 [Collab.syncElements](./excalidraw/excalidraw-app/collab/Collab.tsx#L1338)，经 [Portal.broadcastScene](./excalidraw/excalidraw-app/collab/Portal.tsx#L324) 发往房间。接收端排队解密并合并场景。[reconcileElements](./excalidraw/packages/excalidraw/data/reconcile.ts#L34) 保护本地操作中的元素，比较版本，版本相同时取较低的 versionNonce。Collab 第 1140 行以 NEVER 回写，另行拉取图片。编辑器组件本身未提供完整房间、附件及持久化服务。导图若要跨端重挂父节点，还需事务化检查环路和孤儿节点，单元素版本比较无法保证整棵树有效。
5. **导出与存储。** [公开入口](./excalidraw/packages/excalidraw/index.tsx#L449) 暴露 [exportScene](./excalidraw/packages/excalidraw/scene/export.ts#L1587)，按类型分发到 Canvas、PNG/JPEG 或 SVG。[serializeAsJSON](./excalidraw/packages/excalidraw/data/json.ts#L47) 分开清理本地和数据库状态，本地保留仍使用的附件，数据库 JSON 不含二进制文件。建议工作区保存版本号、页面、元素、导图父子关系、文档引用与资源清单，另设图像发布入口。导出图片无法还原知识库关系。

## 接入和验证

统一使用一个场景管理选择、命中、历史和导出。导图布局生成节点位置，流程图保留端点 ID，文档卡片引用稳定文档 ID。若接入独立编辑器，在适配层映射这些字段，避免两套指针监听器与撤销栈同时响应。协作阶段只选一种共享数据源，防止场景广播和文档同步回写彼此。

验收时在 50% 和 200% 缩放下拖动绑定连线的图形，检查端点跟随、一次撤销还原、空白点击不破坏重做。再以含图片及文档引用的工作区做导出与导入往返。协作接入后增加远端编辑不进入本地撤销、并发重挂不成环的测试。可对照[上游拖动测试](./excalidraw/packages/excalidraw/tests/element/dragElements.test.ts)。
