# AFFiNE 源码研读与整合建议

本地目录 `AFFiNE/`，官方 [canary 提交 168c75c](https://github.com/toeverything/AFFiNE/tree/168c75c38729bb73abfbfbdeee5a1148ff34b978)，提交时间 2026-12-20 UTC，根 package.json 版本 0.27.5。浅克隆，共 10,374 个跟踪文件。以下路径相对仓库根目录，行号对应此提交。只做静态源码检查，未安装依赖、运行或测量上游。

## 从文档到白板

1. `packages/frontend/core/src/blocksuite/view-extensions/editor-view/doc-mode-service.ts:10` 的 patchDocModeService 通过 DocModeExtension 注入编辑器。setEditorMode 改当前编辑器，setPrimaryMode 写文档或文档列表中的默认打开模式。两种状态有意分离。新项目应让同一个文档 ID 在大纲与画布间切换，单次切换不改变默认偏好。
2. `blocksuite/affine/blocks/root/src/edgeless/edgeless-root-block.ts:126` 从根子块寻找 affine:surface。167–215 行把拖动量按 zoom 与 viewScale 归一化，双指缩放先把中心点转为模型坐标，再绕该点缩放。选区、视口及手势是编辑器状态。不要把平移缩放写成逐个移动节点。
3. `blocksuite/framework/std/src/gfx/model/surface/surface-model.ts:34` 以嵌套 Y.Map 表达图元。addElement 在 709–745 行构造模型并在 store.transact 内插入；观察器在 387–451 行分发带 local 标记的增删事件。deleteElement 先计算待删除集合，再在事务中处理父组与删除，updateElement 同样走事务。原型可将导图分支移动、关联线调整和分组删除各自封装为单次可撤销操作。

## 知识库如何反查引用

`packages/frontend/core/src/modules/doc-link/entities/doc-backlinks.ts:30` 的 DocBacklinks 调用 docsSearchService.indexer.aggregate，在 block 索引按 refDocId 匹配目标文档，按来源 docId 分组，保留 blockId、parentBlockId 与 markdownPreview。节电模式与工作区类型共同决定是否优先远程查询。原型可从引用卡片和文本链接派生反向索引，使用稳定 ID，标题重命名时只刷新显示。点击反向链接应打开来源画布并定位图元；删除引用后应能重算，避免手工维护双份链接。

## 持久化与协作

下列路径相对 `packages/common/nbstore/src/`。

| 层 | 关键调用与行为 |
| --- | --- |
| 编辑器与存储 | `frontend/doc.ts:301,398–434,501–525` 的 DocFrontend 订阅存储事件及 Y.Doc 的 update，按任务读取、合并写入 pushDocUpdate 或应用更新。回放带 NBSTORE_ORIGIN，便于区分来源。 |
| 浏览器本地存储 | `impls/idb/doc.ts:35–150` 写入增量，读取时合并 snapshots 和 updates，写回前再次比对快照及更新，防止并发时覆盖较新的内容。 |
| 远程同步 | `sync/doc/peer.ts:307–321,993–1022` 的 DocSyncPeer 订阅两端事件，分开处理本地和远程推送。云端适配位于 `impls/cloud/doc.ts`。 |
| 即时状态 | `sync/awareness/index.ts` 与 `impls/cloud/awareness.ts` 独立处理在线信息。光标和选区无需随文档存档或占用撤销历史。 |

后端 `packages/backend/server/src/core/sync/gateway.ts:468–482,1117` 另做文档动作和工作区同步权限校验。实现多人协作还需鉴权、断线重连、增量补偿和权限变更测试。浏览器缓存、导出文件与跨标签页联动都不能证明多人同步已完成。

## 实施次序与边界

- 原型阶段建议采用单一场景模型，文档、图元、引用和连线各有稳定 ID。画布、导图和文档共享一次保存与撤销入口。验证改名、跨页跳转、刷新恢复、分支删除和撤销后引用一致。
- 下一阶段让持久化接口区分文档内容与二进制附件，补充 IndexedDB 事务、版本迁移和存储配额失败提示。先测同文档多标签并发写入，再引入增量同步。
- 协作阶段单独设计冲突合并、服务端权限与在线状态。验证双端离线编辑后重连收敛、只读用户不能写入、撤权后旧连接失效。
- 根 `LICENSE` 指定 `packages/backend` 和 `packages/common/native` 适用 `packages/backend/server/LICENSE` 中的 EE 条款。其他一般代码按 `LICENSE-MIT`，第三方组件遵循各自许可。本笔记只归纳行为，建议独立实现接口，不把 EE 代码复制到原型。
