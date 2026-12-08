# 企业级售后工单 Agent 项目实战(二)

## 11. Agent 执行控制与 Human-in-the-Loop

### 11.1 企业级 Agent 为什么需要人工介入

#### 11.1.1 为什么需要 Human-in-the-Loop

企业级 Agent 并不是所有操作都应该自动执行。

例如售后工单 Agent：

| 操作             | 风险 | 执行策略       |
| ---------------- | ---- | -------------- |
| 查询订单         | 低   | 自动执行       |
| 查询物流         | 低   | 自动执行       |
| 修改普通工单备注 | 中   | 按权限自动执行 |
| 取消订单         | 高   | 人工审批       |
| 大额退款         | 高   | 人工审批       |

核心原则：

**Agent 负责提出和执行方案，系统负责控制执行边界，人类负责高风险决策。**

#### 11.1.2 人工审批应该放在哪里？

正确流程：

```text
Agent 决定执行高风险操作
          │
          ▼
检查是否需要审批
          │
     ┌────┴────┐
     │         │
   不需要      需要
     │         │
     ▼         ▼
  执行 Tool   创建审批任务
               │
               ▼
          持久化审批信息
               │
               ▼
          Agent 暂停执行
               │
               ▼
          等待人工决策
               │
         ┌─────┴─────┐
         ▼           ▼
        批准         拒绝
         │           │
         ▼           ▼
      恢复执行     终止或走拒绝分支
```

**绝不能先执行高风险 Tool，再补审批记录。**

否则可能出现未经授权的退款、取消订单等操作。

#### 11.1.3 人工审批不是前端状态

审批必须由后端控制。

前端可以展示：

- 等待审批
- 审批通过
- 审批拒绝

但不能由前端直接修改 Run 状态，也不能由前端直接决定 Agent 是否恢复。

正确职责：

| 层级      | 职责                         |
| --------- | ---------------------------- |
| React     | 展示审批任务、提交审批决定   |
| API       | 身份认证、权限校验、幂等控制 |
| 数据库    | 持久化审批任务及状态         |
| Worker    | 恢复 Agent 执行              |
| LangGraph | 保存和恢复中断时的执行上下文 |

#### 11.1.4 为什么审批必须持久化？

假设 Agent 等待审批期间：

- Worker 进程退出
- 服务重启
- 用户关闭浏览器
- SSE 连接断开

审批任务仍然必须存在。

因此不能依赖：

```python
approval_waiting = {}
```

也不能依赖 React 状态或 Worker 内存。

必须持久化：

- 审批任务及其状态
- 关联的 Run
- 被审批的业务操作及参数
- Agent 执行上下文与 Checkpoint
- 审批人、审批结果和时间

#### 11.1.5 必须保证的四个工程约束

| 约束       | 目标                            |
| ---------- | ------------------------------- |
| 执行安全   | 未审批不能执行高风险操作        |
| 状态持久化 | 进程退出后审批任务仍然存在      |
| 幂等       | 重复提交审批不能重复生效        |
| 恢复安全   | 同一审批不能重复触发 Agent 恢复 |

特别注意：

**审批幂等和 Tool 执行幂等是两件事。**

审批只生效一次，不代表退款 Tool 一定只执行一次。Tool 还需要自己的幂等保护。

#### 11.1.6 本节总结

Human-in-the-Loop 的本质不是给 Agent 增加一个人工确认按钮，而是建立一套可靠的执行控制机制。

需要同时解决：

1. 哪些操作必须审批？
2. 在哪里暂停 Agent？
3. 如何持久化中断上下文？
4. 谁可以审批？
5. 如何避免重复审批？
6. 审批后如何安全恢复？
7. Worker 崩溃后如何继续？

面试表达：

> 企业级 Agent 通常采用 Human-in-the-Loop 控制高风险操作。在执行前创建持久化审批任务，通过工作流中断机制暂停 Agent，并保存 Checkpoint。审批接口负责权限和幂等，审批通过后由 Worker 恢复执行，同时通过 Tool 级幂等保证业务操作不会重复执行。

### 11.2 LangGraph Interrupt 与暂停语义

#### 11.2.1 interrupt() 的作用

LangGraph 提供 `interrupt()`，允许 Graph 在执行过程中主动中断，等待外部输入。

典型场景：

- 大额退款等待审批
- 取消订单等待确认
- 高风险业务操作等待人工授权

示例：

```python
from langgraph.types import interrupt

def refund_node(state):
    decision = interrupt({
        "type": "refund_approval",
        "amount": state["refund_amount"],
        "reason": state["refund_reason"],
    })

    if not decision["approved"]:
        return {"refund_status": "rejected"}

    return {"refund_status": "approved"}
```

执行到 `interrupt()` 时：

1. Graph 暂停。
2. 当前工作流状态通过 Checkpointer 保存。
3. 向调用方返回中断信息。
4. 等待外部恢复指令。

注意：`interrupt()` 不是普通的 Python 异常，也不是让 Worker 线程一直阻塞等待。

#### 11.2.2 interrupt() 不是 Python 函数断点

这是最容易产生误解的地方。

假设：

```python
def refund_node(state):
    print("开始审批")

    decision = interrupt({
        "amount": 2000
    })

    print("审批结束")

    return {"approved": decision["approved"]}
```

恢复时不能认为 Python 函数一定从 `interrupt()` 后面继续执行。

LangGraph 可能重新执行包含 `interrupt()` 的节点，并在执行到对应中断位置时使用恢复输入。

因此：

```python
def refund_node(state):
    create_refund_record()  # 不应该无保护地重复执行

    decision = interrupt({
        "amount": 2000
    })

    execute_refund() 
```

这种设计存在副作用重复执行风险。

**原则：interrupt 前不要执行不可重复的业务副作用。**

#### 11.2.3 Command(resume=...) 如何恢复

人工审批通过后，可以使用 `Command(resume=...)` 恢复 Graph。

```python
from langgraph.types import Command

result = await graph.ainvoke(
    Command(resume={
        "approved": True,
        "approver_id": "admin-001",
    }),
    config={
        "configurable": {
            "thread_id": thread_id,
        }
    },
)
```

关键点：

| 内容                  | 作用                       |
| --------------------- | -------------------------- |
| `Command(resume=...)` | 提供中断恢复输入           |
| `thread_id`           | 找到原来的工作流执行上下文 |
| Checkpointer          | 恢复持久化的工作流状态     |

不能随便创建一个新 Thread，否则无法恢复原来的执行上下文。

#### 11.2.4 Thread 与 Run 的关系

在我们的项目中，需要明确区分：

| 概念       | 职责                                 |
| ---------- | ------------------------------------ |
| Run        | 一次业务执行任务                     |
| Thread     | LangGraph 工作流持续执行的上下文标识 |
| Checkpoint | 工作流某个时刻的持久化状态           |
| Approval   | 一次人工审批任务                     |

建议一个 Agent Run 使用一个稳定的 Thread ID：

```text
Run
 │
 ├── run_id
 │
 ├── thread_id
 │
 ├── Checkpoints
 │
 └── Approval Tasks
```

Thread ID 必须与租户和 Run 的归属关系一起进行服务端校验，不能相信客户端随意传入的 Thread ID。

#### 11.2.5 企业级实现中的重要边界

| 问题          | 解决方式                |
| ------------- | ----------------------- |
| Worker 崩溃   | Checkpointer 持久化     |
| 浏览器关闭    | 审批任务独立持久化      |
| 重复审批      | Approval 状态守卫和幂等 |
| 恢复重复触发  | 恢复任务幂等控制        |
| Tool 重复执行 | Tool 业务幂等           |
| 越权恢复      | 后端权限和租户校验      |

特别注意：

`interrupt()` 本身不负责审批权限，也不负责审批记录的业务幂等。

这些必须由我们的后端控制。

#### 11.2.6 本节总结

LangGraph 的人工介入机制由三个核心部分组成：

1. `interrupt()`：暂停工作流，等待外部输入。
2. Checkpointer：持久化和恢复工作流状态。
3. `Command(resume=...)`：向原工作流提供恢复输入。

面试表达：

> LangGraph 通过 interrupt 实现工作流中断，通过 Checkpointer 持久化执行上下文，再通过 Command(resume=...) 恢复原 Thread。由于恢复时中断所在节点可能重新执行，因此必须避免中断前的非幂等副作用，并在业务层实现审批与 Tool 的幂等控制。

### 11.3 Checkpointer 与中断上下文持久化

#### 11.3.1 为什么需要 Checkpointer？

`interrupt()` 可以暂停 Graph，但要支持 Worker 崩溃、服务重启后的恢复，必须持久化工作流状态。

例如：

```text
Worker 执行 Agent
       │
       ▼
发现需要人工审批
       │
       ▼
interrupt()
       │
       ▼
Checkpointer 保存状态
       │
       ▼
Worker 退出
       │
       ▼
服务重新启动
       │
       ▼
读取原来的 Checkpoint
       │
       ▼
使用原 thread_id 恢复 Graph
```

核心原则：

**Worker 是执行载体，不是工作流状态的唯一存储位置。**

#### 11.3.2 Checkpoint 保存什么？

Checkpoint 用于保存 Graph 的可恢复状态，通常包括：

- Graph 当前执行进度
- 各节点产生的状态数据
- 待处理的中断信息
- 工作流恢复所需的执行元数据

它不是简单的聊天记录，也不是 RunEvent。

三者职责不同：

| 数据       | 职责                   |
| ---------- | ---------------------- |
| Run        | 业务执行任务及生命周期 |
| RunEvent   | 执行过程的事件历史     |
| Checkpoint | Graph 可恢复的执行状态 |

不能把 RunEvent 当成 Checkpoint 使用。

#### 11.3.3 为什么使用 PostgreSQL Checkpointer？

生产环境不能依赖进程内存保存工作流状态。

LangGraph 提供 PostgreSQL Checkpointer，可以将 Checkpoint 持久化到 PostgreSQL。

示意：

```python
from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver

async with AsyncPostgresSaver.from_conn_string(
    DATABASE_URL
) as checkpointer:
    await checkpointer.setup()

    graph = builder.compile(
        checkpointer=checkpointer
    )
```

注意：

- `setup()` 用于初始化 Checkpointer 所需的数据结构。
- 生产环境应通过部署迁移或初始化流程管理数据库结构。
- 不应该在每次 Run 执行时重复执行数据库初始化。
- Checkpointer 的连接和生命周期需要与应用资源管理协调。

#### 11.3.4 Run 与 Thread 如何关联？

建议在 Run 中持久化稳定的 `thread_id`。

```text
AgentRun
  │
  ├── run_id
  ├── status
  ├── attempt
  └── thread_id
          │
          ▼
    LangGraph Checkpointer
          │
          ▼
      Checkpoint
```

一个 Run 对应一个稳定的 Thread。

恢复时必须使用原来的 `thread_id`：

```python
config = {
    "configurable": {
        "thread_id": run.thread_id
    }
}
```

不能在恢复时生成新 Thread，否则无法找到原来的工作流上下文。

Thread ID 也不能代替权限校验，后端必须确认 Thread 确实属于当前租户和 Run。

#### 11.3.5 为什么不能只依赖 Checkpoint？

Checkpoint 只解决 Graph 状态恢复，不负责整个业务生命周期。

例如：

```text
Run: WAITING_APPROVAL
Approval: APPROVED
Checkpoint: 存在
```

此时才具备恢复执行的基本条件。

如果：

```text
Run: CANCELLED
Approval: APPROVED
Checkpoint: 存在
```

就不能因为 Checkpoint 存在而恢复。

因此恢复前必须校验：

1. Run 是否允许恢复。
2. Approval 是否已经合法批准。
3. Approval 是否属于当前 Run。
4. Checkpoint 是否存在且可恢复。
5. 当前 attempt 是否仍然有效。
6. 是否已经有其他恢复任务在执行。

#### 11.3.6 企业级恢复架构

```text
              PostgreSQL
                  │
       ┌──────────┼──────────┐
       ▼          ▼          ▼
      Run      Approval   Checkpoint
       │          │          │
       └──────────┼──────────┘
                  │
                  ▼
             恢复条件校验
                  │
                  ▼
              Worker
                  │
                  ▼
       graph.ainvoke(Command(resume=...))
                  │
                  ▼
             Agent 继续执行
```

还需要注意：Run、Approval 和 Checkpoint 可能由不同事务或存储机制管理，不能假设三者天然原子提交。后续需要通过恢复任务、幂等键和状态守卫处理跨存储一致性。

#### 11.3.7 本节总结

本节核心：

- Checkpointer 保存 Graph 可恢复状态。
- PostgreSQL Checkpointer 支持进程退出后的状态恢复。
- Run 与 Thread 必须建立稳定关联。
- 恢复必须使用原来的 thread_id。
- Checkpoint 存在不代表业务上允许恢复。
- Run、Approval、Checkpoint 必须进行一致性校验。

面试表达：

> 企业级 Agent 需要将工作流状态与 Worker 生命周期解耦。我会使用 PostgreSQL Checkpointer 持久化 LangGraph Checkpoint，在 Run 中保存稳定的 thread_id。Worker 重启后根据 Run 和审批状态校验恢复条件，再使用原 Thread 恢复 Graph，同时通过恢复任务幂等和状态守卫防止重复执行。

### 11.4 审批任务模型与数据库设计

#### 11.4.1 为什么 Approval 需要独立数据表？

不能简单在 AgentRun 中增加：

```python
approved = True
```

因为一个 Run 可能有多个审批任务：

```text
AgentRun
   │
   ├── Approval 1：取消订单
   │       └── APPROVED
   │
   └── Approval 2：退款 2000 元
           └── PENDING
```

每个审批任务都需要独立的状态、审批人、审批时间和业务参数。

因此建议建立独立的 Approval 数据表。

#### 11.4.2 Approval 核心数据结构

建议字段：

| 字段            | 类型     | 说明                  |
| --------------- | -------- | --------------------- |
| id              | UUID     | 审批任务 ID           |
| tenant_id       | UUID     | 租户 ID               |
| run_id          | UUID     | 关联 AgentRun         |
| thread_id       | String   | 关联 LangGraph Thread |
| status          | Enum     | 审批状态              |
| approval_type   | String   | 审批类型              |
| title           | String   | 审批标题              |
| payload         | JSON     | 待审批业务参数快照    |
| requested_at    | DateTime | 创建时间              |
| decided_by      | UUID     | 审批人                |
| decided_at      | DateTime | 审批时间              |
| decision_reason | Text     | 审批意见              |
| expires_at      | DateTime | 过期时间              |

注意：

`payload` 应保存审批时的业务参数快照，不能在恢复时直接相信客户端重新提交的退款金额等参数。

#### 11.4.3 Approval 状态机

建议状态：

```text
PENDING
   │
   ├────────► APPROVED
   │
   ├────────► REJECTED
   │
   ├────────► EXPIRED
   │
   └────────► CANCELLED
```

状态转换：

| 当前状态 | 目标状态  | 允许条件                     |
| -------- | --------- | ---------------------------- |
| PENDING  | APPROVED  | 有审批权限，审批有效         |
| PENDING  | REJECTED  | 有审批权限，审批有效         |
| PENDING  | EXPIRED   | 超过审批期限                 |
| PENDING  | CANCELLED | 关联业务取消或审批被合法撤销 |

终态不能随意修改。

例如已经 APPROVED 的审批不能再次变成 REJECTED。

#### 11.4.4 Approval 与 Run 状态必须分离

Approval 和 Run 表达的是不同业务含义。

| Approval  | Run                          |
| --------- | ---------------------------- |
| PENDING   | WAITING_APPROVAL             |
| APPROVED  | RUNNING（恢复后）            |
| REJECTED  | FAILED 或业务定义的终止状态  |
| EXPIRED   | FAILED 或业务定义的终止状态  |
| CANCELLED | CANCELLED 或其他合法终止状态 |

特别注意：

`APPROVED` 不等于 `COMPLETED`。

审批通过只是允许 Agent 继续执行，并不代表退款已经成功。

#### 11.4.5 审批记录与执行事件分工

Approval 表保存审批当前状态和审计信息。

RunEvent 保存整个执行过程的事件历史。

例如：

```text
RunEvent:
  step_started
  approval_requested
  approval_approved
  step_started
  tool_started
  tool_completed
  run_completed
```

Approval 表则保存：

```text
Approval:
  id
  run_id
  status = APPROVED
  decided_by
  decided_at
  decision_reason
```

两者不能互相替代。

#### 11.4.6 数据一致性与并发安全

审批操作需要事务保护。

建议：

1. 查询 Approval 时加行锁。
2. 确认当前状态为 PENDING。
3. 校验租户、审批权限和有效期。
4. 更新审批结果及审批人。
5. 在同一事务内写入审批事件。
6. 提交事务。

伪代码：

```python
async with session.begin():
    approval = await get_approval_for_update(
        session,
        approval_id,
    )

    if approval.status != "PENDING":
        raise ConflictError()

    validate_approver(user, approval)
    validate_expiration(approval)

    approval.status = "APPROVED"
    approval.decided_by = user.id
    approval.decided_at = utc_now()

    record_approval_event(...)
```

这样可以避免两个管理员同时审批，导致两个结果都成功。

#### 11.4.7 审批与恢复任务的边界

不要在审批数据库事务中直接执行完整的 Agent Graph。

推荐：

```text
审批事务
   │
   ├── 更新 Approval
   ├── 写入审批事件
   └── 创建恢复任务 / Outbox
             │
             ▼
         Worker 消费
             │
             ▼
         恢复 Graph
```

这样即使 Worker 暂时不可用，审批结果也不会丢失。

恢复任务需要独立幂等控制，避免重复触发。

#### 11.4.8 本节总结

Approval 是独立业务实体：

- 一个 Run 可以关联多个 Approval。
- Approval 有独立状态机。
- 审批记录需要支持审计。
- 审批参数必须保存快照。
- Approval 状态不能代替 Run 状态。
- 审批结果和恢复任务需要通过事务及幂等机制衔接。

面试表达：

> 我会将人工审批建模为独立的 Approval 实体，而不是在 Run 上增加一个布尔字段。Approval 与 Run 一对多关联，具有独立状态机和审计信息。审批通过后，通过事务写入审批结果和恢复任务，再由 Worker 幂等地恢复 Graph，避免审批事务与长时间工作流执行耦合。

### 11.5 审批 API、权限与幂等

#### 11.5.1 审批 API 设计

建议提供以下接口：

| 方法 | 接口                      | 作用         |
| ---- | ------------------------- | ------------ |
| GET  | `/approvals`              | 查询审批任务 |
| GET  | `/approvals/{id}`         | 查询审批详情 |
| POST | `/approvals/{id}/approve` | 批准         |
| POST | `/approvals/{id}/reject`  | 拒绝         |

审批请求示例：

```json
{
  "decision_reason": "退款理由符合业务规则"
}
```

审批人身份必须从服务端认证上下文获取，不能相信客户端传入的 `approver_id`。

#### 11.5.2 权限校验

审批接口至少需要校验：

1. 用户是否已经认证。
2. 用户是否属于该 Approval 的租户。
3. 用户是否具有对应审批权限。
4. 当前用户是否允许审批该业务类型。
5. Approval 是否仍然处于 PENDING。
6. Approval 是否已经过期。
7. 当前 Run 是否允许接受审批结果。

**知道 Approval ID 不代表有权审批。**

必须由后端执行资源级权限校验，避免 IDOR（不安全的直接对象引用）漏洞。

#### 11.5.3 并发审批保护

假设两个管理员同时操作：

```text
管理员 A：批准
管理员 B：拒绝
```

必须保证只有一个请求成功改变审批状态。

可以使用数据库行锁：

```python
async with session.begin():
    approval = await get_approval_for_update(
        session,
        approval_id,
    )

    if approval.status != "PENDING":
        raise ConflictError()

    approval.status = "APPROVED"
    approval.decided_by = user.id
```

也可以使用条件更新：

```sql
UPDATE approvals
SET status = 'APPROVED'
WHERE id = :approval_id
  AND tenant_id = :tenant_id
  AND status = 'PENDING';
```

通过检查受影响行数判断是否成功。

关键是状态转换必须具有原子性。

#### 11.5.4 审批幂等

网络超时可能导致：

```text
第一次请求：
服务端已经批准
客户端没有收到响应

第二次请求：
客户端重新提交批准
```

需要区分：

- 第一次请求已经成功。
- 第一次请求尚未处理。
- 第一次请求正在处理。
- 第二次请求与第一次请求内容不同。

建议使用：

```
tenant_id + approval_id + idempotency_key
```

作为请求幂等标识，并保存请求结果。

相同幂等键、相同请求内容：返回已有结果。

相同幂等键、不同请求内容：返回冲突。

新的幂等键但 Approval 已经终结：不能再次改变审批结果。

#### 11.5.5 审批幂等不等于恢复幂等

这是企业级系统特别重要的区别。

```text
审批请求
    │
    ▼
Approval = APPROVED
    │
    ▼
创建恢复任务
    │
    ▼
Worker 消费恢复任务
    │
    ▼
恢复 LangGraph
```

可能出现：

- 审批成功，但 Worker 尚未消费任务。
- Worker 已经恢复，但消息重复投递。
- Worker 执行中崩溃。
- 多个 Worker 同时尝试恢复同一个 Run。

因此需要不同层次的幂等：

| 层次     | 保护目标                       |
| -------- | ------------------------------ |
| 审批 API | 同一审批决定只生效一次         |
| 恢复任务 | 同一恢复请求不会重复创建       |
| Worker   | 同一恢复任务不会被并发执行     |
| Tool     | 同一业务操作不会重复产生副作用 |

#### 11.5.6 审批 API 的事务边界

推荐使用 Transactional Outbox：

```text
数据库事务
    │
    ├── Approval 更新为 APPROVED
    │
    ├── 写入审批 RunEvent
    │
    └── 写入恢复 Outbox 任务
              │
              ▼
          提交事务
              │
              ▼
         Outbox Worker
              │
              ▼
          恢复 Agent
```

这样审批结果与恢复任务可以在同一个数据库事务内提交。

避免出现审批成功，但恢复任务因为进程崩溃而永久丢失的问题。

#### 11.5.7 本节总结

企业级审批 API 必须具备：

- 身份认证与资源级权限校验。
- 租户隔离。
- 数据库原子状态转换。
- 请求幂等。
- 恢复任务幂等。
- Tool 业务幂等。
- Outbox 可靠投递。

面试表达：

> 人工审批接口需要同时解决权限、并发和幂等问题。我会通过租户与资源级权限校验保护审批数据，通过数据库条件更新或行锁保证状态转换原子性，并使用幂等键防止重复审批。审批结果与恢复任务通过 Transactional Outbox 保证可靠衔接，Worker 再通过任务幂等和执行锁避免重复恢复。

### 11.6 人工批准/拒绝后的恢复执行

#### 11.6.1 审批通过后的执行流程

审批通过不代表 Agent 已经执行完成。

正确流程：

```text
管理员批准
    │
    ▼
Approval = APPROVED
    │
    ▼
创建恢复任务
    │
    ▼
Worker 认领恢复任务
    │
    ▼
校验 Run、Approval、Checkpoint
    │
    ▼
使用原 thread_id 恢复 Graph
    │
    ▼
Command(resume=...)
    │
    ▼
Agent 继续执行
    │
    ▼
执行退款 Tool
    │
    ▼
Run 完成
```

不能重新创建一个 Run，否则会丢失原来的执行上下文和生命周期关联。

#### 11.6.2 使用原 Thread 恢复 Graph

示例：

```python
from langgraph.types import Command

config = {
    "configurable": {
        "thread_id": run.thread_id,
    }
}

result = await graph.ainvoke(
    Command(resume={
        "approved": True,
        "approval_id": str(approval.id),
    }),
    config=config,
)
```

注意：

- `thread_id` 必须来自服务端持久化数据。
- 不接受客户端随意指定 Thread。
- 恢复前必须确认审批结果合法。
- 必须使用原来的 Checkpointer。

#### 11.6.3 Worker 恢复任务认领

消息队列可能重复投递同一个任务。

因此不能仅依赖消息队列保证不重复执行。

建议恢复任务具有独立状态：

```text
PENDING
   │
   ▼
PROCESSING
   │
   ├──► COMPLETED
   │
   └──► FAILED
```

Worker 认领任务时使用数据库原子操作：

```sql
UPDATE approval_resume_jobs
SET status = 'PROCESSING',
    worker_id = :worker_id,
    claimed_at = NOW()
WHERE id = :job_id
  AND status = 'PENDING';
```

只有成功更新的 Worker 才能继续执行。

对于 Worker 崩溃，需要额外设计执行租约：

- 保存 `lease_expires_at`
- 定期续租
- 租约过期后允许重新认领
- 使用 fencing token 或 attempt 校验阻止旧 Worker 迟到操作

注意：恢复任务认领只能防止并发认领，不能单独解决进程崩溃后 Graph 执行状态的不确定性。

#### 11.6.4 恢复前必须进行状态校验

Worker 不能拿到任务就直接恢复 Graph。

必须检查：

| 检查项     | 要求                          |
| ---------- | ----------------------------- |
| Run        | 仍允许恢复                    |
| Approval   | 已经 APPROVED                 |
| 租户       | 任务、审批和 Run 属于同一租户 |
| Thread     | 与原 Run 关联                 |
| Checkpoint | 存在且可恢复                  |
| attempt    | 与当前执行代次一致            |
| 恢复任务   | 尚未成功处理                  |

如果 Run 已经 CANCELLED，即使 Approval 是 APPROVED，也不能恢复。

#### 11.6.5 审批拒绝后的处理

拒绝不应该执行被拒绝的 Tool。

可以通过恢复输入进入明确的拒绝分支：

```python
decision = interrupt({
    "type": "refund_approval",
    "amount": state["refund_amount"],
})

if not decision["approved"]:
    return {
        "refund_status": "rejected",
    }

return await execute_refund(...)
```

实际业务中还需要根据拒绝策略决定：

- 直接终止 Run。
- 记录拒绝原因后进入其他安全业务分支。
- 通知用户并等待新的业务输入。

拒绝之后不能继续执行原本未经批准的高风险操作。

#### 11.6.6 Tool 幂等仍然不可缺少

即使恢复任务只执行一次，也不能保证 Tool 副作用只发生一次。

例如：

```text
Worker 调用退款接口
       │
       ▼
支付平台退款成功
       │
       ▼
Worker 崩溃
       │
       ▼
系统无法确认退款是否成功
       │
       ▼
恢复执行
```

如果再次退款，就可能产生重复副作用。

因此退款 Tool 应使用稳定的业务幂等键，例如：

```text
refund:{approval_id}
```

支付服务也必须支持幂等，或者提供结果查询和对账机制。

**恢复幂等与业务操作幂等必须分开设计。**

#### 11.6.7 本节总结

审批恢复需要四层保护：

1. Approval 状态决定是否允许恢复。
2. Run 状态决定是否允许继续执行。
3. 恢复任务认领防止多个 Worker 并发恢复。
4. Tool 业务幂等防止外部副作用重复。

面试表达：

> 审批通过后，我不会创建新的 Run，而是通过原 Run 关联的 thread_id 和 PostgreSQL Checkpointer 恢复 LangGraph。恢复任务采用数据库原子认领和租约机制，避免多个 Worker 并发恢复。同时在恢复前校验 Run、Approval 和 attempt 状态，并为退款等外部 Tool 设置独立业务幂等键，处理 Worker 崩溃造成的执行结果不确定性。

### 11.7 审批超时、撤销与异常恢复

#### 11.7.1 审批超时处理

审批任务不能无限期等待。

创建审批任务时设置：

```python
expires_at = utc_now() + timedelta(minutes=30)
```

超时处理可以通过定时扫描或延迟任务实现。

状态转换：

```text
PENDING
   │
   ├── APPROVED
   ├── REJECTED
   ├── EXPIRED
   └── CANCELLED
```

超时任务必须使用原子状态转换：

```sql
UPDATE approvals
SET status = 'EXPIRED'
WHERE id = :approval_id
  AND status = 'PENDING'
  AND expires_at <= NOW();
```

只有成功更新的任务才能执行后续处理。

不能仅依赖前端倒计时判断是否过期。

#### 11.7.2 审批撤销

需要区分两种情况：

**情况一：审批仍然处于 PENDING**

可以由有权限的用户或业务系统将其取消。

**情况二：审批已经 APPROVED**

不能简单把 APPROVED 改回 PENDING 或 REJECTED。

需要进一步检查恢复任务状态：

| 当前情况           | 处理方式                       |
| ------------------ | ------------------------------ |
| 尚未创建恢复任务   | 根据业务规则取消审批或 Run     |
| 恢复任务尚未执行   | 通过状态守卫阻止恢复           |
| Agent 已经恢复     | 通过执行控制阻止后续未执行操作 |
| 外部 Tool 已经执行 | 根据业务规则执行补偿或人工处理 |

特别注意：

**撤销审批不等于撤销已经发生的业务副作用。**

例如退款已经成功，不能仅修改数据库状态就认为退款已经撤销。

#### 11.7.3 审批与 Run 取消的并发竞态

假设：

```text
管理员：批准审批
用户：取消 Run
```

两个请求几乎同时发生。

可能产生的问题：

```text
Approval = APPROVED
Run = CANCELLED
恢复任务 = PENDING
```

如果 Worker 不检查 Run 状态，就可能恢复一个已经取消的 Run。

建议：

1. 审批和取消操作都使用统一的 Run 状态守卫。
2. 对 Run 行加锁，协调并发状态转换。
3. 校验 Approval 与 Run 的关联关系。
4. 使用事务写入审批结果和恢复任务。
5. Worker 执行前再次检查 Run 状态和 attempt。
6. 通过执行租约和 fencing token 阻止旧 Worker 继续写入。

关键原则：

**前端取消 SSE 不等于取消 Agent Run；必须通过后端取消接口改变真实执行状态。**

#### 11.7.4 Worker 崩溃后的恢复

Worker 恢复 Graph 后可能突然崩溃。

此时不能确定：

- Graph 是否已经完成。
- Checkpoint 是否已经更新。
- Tool 是否已经产生外部副作用。
- RunEvent 是否已经持久化。
- 恢复任务是否已经成功。

因此不能简单地重新执行整个 Graph。

建议恢复流程：

```text
Worker 崩溃
    │
    ▼
恢复任务租约过期
    │
    ▼
新 Worker 重新认领
    │
    ▼
检查 Run / Approval / Checkpoint
    │
    ▼
检查 Tool 执行记录
    │
    ▼
判断是否存在不确定的外部副作用
    │
    ├── 可以安全重试
    │       │
    │       ▼
    │    幂等恢复
    │
    └── 结果不确定
            │
            ▼
       查询外部业务系统
            │
            ▼
       对账或人工处理
```

#### 11.7.5 为什么需要 Tool 执行记录？

Checkpoint 只能反映 Graph 工作流状态，不能保证外部系统的副作用一定成功或失败。

例如：

```text
Agent 调用退款 Tool
       │
       ▼
支付平台退款成功
       │
       ▼
Worker 崩溃
       │
       ▼
数据库没有记录成功结果
```

如果直接重试，可能重复退款。

因此需要：

- 稳定的业务幂等键。
- Tool 执行记录。
- 外部系统结果查询。
- 必要时进行人工对账。

对于无法确定结果的操作，宁可进入人工处理，也不能盲目重试。

#### 11.7.6 超时与异常恢复的状态边界

| 对象       | 需要处理的问题             |
| ---------- | -------------------------- |
| Approval   | 超时、拒绝、取消           |
| Run        | 取消、失败、终态保护       |
| Checkpoint | 恢复上下文                 |
| Resume Job | 重复投递、租约过期         |
| Worker     | 崩溃、旧 Worker 迟到       |
| Tool       | 外部副作用不确定、重复执行 |

这些状态不能简单合并成一个状态字段。

#### 11.7.7 本节总结

企业级审批系统必须考虑：

1. 审批超时由后端处理。
2. 已批准审批不能随意回退。
3. 审批和 Run 取消必须协调并发。
4. Worker 崩溃后不能盲目重放。
5. Checkpoint 不能代替 Tool 执行记录。
6. 外部副作用不确定时需要幂等查询和对账。

面试表达：

> 我会通过审批过期时间和原子状态转换处理审批超时，通过数据库状态守卫协调审批与 Run 取消的并发。Worker 崩溃后，先检查 Checkpoint、恢复任务和 Tool 执行记录，对不确定的外部副作用执行幂等查询或对账，而不是直接重放整个 Graph。对于已经发生的业务副作用，需要通过补偿或人工处理解决。

### 11.8 React 审批交互与 Run Timeline 联动

#### 11.8.1 前端审批交互的职责边界

React 审批页面不是审批状态的最终权威，而是后端审批状态的展示和操作入口。

前端负责：

- 展示待审批任务及其关联 Run。
- 展示审批所需的业务信息和参数快照。
- 提交批准、拒绝操作。
- 根据 API 响应反馈操作结果。
- 通过 SSE 和查询接口同步 Run 后续状态。

后端负责：

- 判断用户是否有权审批。
- 原子完成审批状态转换。
- 触发恢复任务。
- 决定 Run 是否恢复、失败或结束。
- 持久化审批审计记录。

**核心原则：前端可以乐观反馈用户操作，但不能自行认定 Run 已经恢复执行。**

#### 11.8.2 Approval 与 Run Timeline 的关系

一个 Run 可能触发多次人工审批，因此不能把 Approval 状态直接塞进 Run 的单一状态字段。

建议的数据关系：

```text
Run
 ├── RunEvent(seq=1, status_changed)
 ├── RunEvent(seq=2, step_started)
 ├── RunEvent(seq=3, approval_requested)
 ├── Approval(id=A1, status=PENDING)
 ├── RunEvent(seq=4, status_changed: WAITING_APPROVAL)
 ├── RunEvent(seq=5, approval_resolved)
 └── RunEvent(seq=6, status_changed: RUNNING)
```

其中：

- `run_id`：关联执行任务。
- `approval_id`：唯一标识审批任务。
- `seq`：保证同一 Run 内事件顺序。
- Approval 表：保存审批状态、审批人、审批时间和审计信息。
- RunEvent 表：保存时间线所需的事件记录。

Approval 是业务实体，RunEvent 是事件记录，两者不能混为一谈。

#### 11.8.3 前端事件协议

在现有 RunEvent 协议上扩展审批事件。

建议新增：

| 事件                 | 含义             |
| -------------------- | ---------------- |
| `approval_requested` | 产生待审批任务   |
| `approval_resolved`  | 审批已批准或拒绝 |
| `approval_expired`   | 审批超时         |
| `approval_cancelled` | 审批被撤销       |

事件至少应包含：

```ts
interface ApprovalEvent {
  run_id: string
  seq: number
  event_type:
    | 'approval_requested'
    | 'approval_resolved'
    | 'approval_expired'
    | 'approval_cancelled'
  approval_id: string
  attempt: number
  created_at: string
}
```

审批详情不建议全部塞入 SSE 事件。SSE 只负责通知状态变化，前端通过 Approval API 获取完整详情。

这样可以避免事件负载过大，也能让审批详情拥有独立的权限控制。

#### 11.8.4 Provider 的状态管理

现有 Provider 已经负责多 Run 隔离和事件顺序管理，审批状态应沿用同样的隔离原则。

建议增加：

```ts
type ApprovalStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'expired'
  | 'cancelled'

interface Approval {
  id: string
  runId: string
  status: ApprovalStatus
  createdAt: string
  resolvedAt: string | null
}
```

状态关联必须使用：

```text
run_id + approval_id
```

不能只使用一个全局 `currentApproval`。

否则多个 Run 同时产生审批时，可能发生：

- A Run 的审批显示在 B Run 上。
- 一个审批的结果覆盖另一个审批。
- 旧 SSE 事件覆盖较新的审批状态。

事件处理继续复用现有的 `seq` 去重与顺序保护机制。

#### 11.8.5 批准与拒绝的交互流程

```text
用户点击批准
    ↓
调用 Approval API
    ↓
后端校验权限和审批状态
    ↓
原子更新 Approval
    ↓
创建恢复任务
    ↓
API 返回审批操作结果
    ↓
前端更新审批操作反馈
    ↓
SSE 推送后续 Run 状态事件
    ↓
Run Timeline 更新执行状态
```

拒绝流程类似，但不应该恢复执行被拒绝的工具操作。

需要特别区分两个结果：

- 审批 API 成功：代表审批操作已经被后端接受并持久化。
- Run 恢复成功：代表恢复执行已经实际发生。

两者不是同一个状态。

#### 11.8.6 API 响应与 SSE 竞态

真实系统中，可能出现：

1. 用户点击批准。
2. 后端完成审批并提交事务。
3. SSE 事件先于 HTTP 响应到达。
4. HTTP 响应随后返回。

也可能 HTTP 响应先到，SSE 事件后到。

因此前端不能假设两者具有固定顺序。

建议规则：

| 来源              | 前端职责                  |
| ----------------- | ------------------------- |
| Approval API      | 确认本次用户操作结果      |
| SSE               | 更新 Run 时间线和事件状态 |
| Approval 查询 API | 对账和恢复完整审批详情    |
| Run 查询 API      | 确认 Run 当前权威状态     |

不能因为 API 返回批准成功，就直接把 Run 改成 RUNNING。

#### 11.8.7 页面组件职责

建议保持组件职责清晰：

| 组件              | 职责                    |
| ----------------- | ----------------------- |
| AgentPage         | 页面组合与 Run 选择     |
| AgentChatProvider | Run、事件、审批状态协调 |
| RunEventTimeline  | 按 seq 展示执行事件     |
| ApprovalPanel     | 展示审批详情            |
| ApprovalActions   | 执行批准、拒绝操作      |
| RunStatusPanel    | 展示 Run 当前状态       |

ApprovalPanel 不应该直接修改 Run 状态，也不应该绕过 Provider 自己维护另一套 Run 事件流。

#### 11.8.8 关键异常场景

| 场景                | 正确处理                                |
| ------------------- | --------------------------------------- |
| 用户重复点击批准    | 禁用重复操作，后端仍必须幂等            |
| API 超时            | 查询审批状态，不盲目认定失败            |
| API 成功但 SSE 延迟 | 保留审批操作成功反馈，等待 Run 状态同步 |
| SSE 断线            | 根据最后 seq 恢复事件                   |
| 多 Run 同时审批     | 按 run_id 和 approval_id 隔离           |
| 旧事件晚到          | 根据 seq 和状态保护拒绝回退             |
| 页面刷新            | 重新查询 Run 和关联 Approval            |
| 用户无审批权限      | 展示权限错误，不允许本地伪造成功        |

#### 11.8.9 面试表达

企业级 Agent 的审批前端不能只是一个批准按钮。

我会将 Approval 设计为独立业务实体，通过 `approval_id` 和 `run_id` 与执行任务关联。前端通过 Approval API 执行审批操作，通过 SSE 接收 Run 生命周期事件，并利用事件序号处理乱序、重复和断线恢复。

同时明确 API 操作成功与 Run 恢复成功是两个不同语义，避免前端乐观更新造成状态不一致。

### 11.9 全链路测试与并发安全

#### 11.9.1 测试目标

审批功能不能只测试 API 返回成功，还必须验证：

- Approval 状态转换正确。
- Run 与 Approval 状态一致。
- Graph 能够正确暂停和恢复。
- Checkpoint 能够持久化并恢复。
- 恢复任务不会重复执行。
- Tool 外部副作用不会重复发生。
- 多租户、多用户和多 Run 之间互相隔离。

核心原则：**验证系统最终状态和真实副作用，而不只是验证接口响应。**

#### 11.9.2 Approval 并发测试

模拟两个请求同时批准同一个 Approval：

```text
Request A ─┐
           ├── PENDING → APPROVED
Request B ─┘
```

预期：

- 只有一个请求真正完成状态转换。
- 另一个请求根据幂等协议返回已有结果或冲突。
- 只产生一份有效审批审计结果。
- 只产生一条有效恢复任务。

推荐使用数据库原子条件更新：

```sql
UPDATE approvals
SET status = 'approved',
    approved_by = :user_id,
    resolved_at = NOW()
WHERE id = :approval_id
  AND status = 'pending'
RETURNING id;
```

受影响行数为 1，代表状态转换成功；为 0，则说明审批已被处理或状态不允许转换。

不能只依赖前端禁用按钮，因为多个客户端、网络重试和恶意请求都可能绕过前端限制。

#### 11.9.3 恢复任务并发测试

多个 Worker 可能同时扫描到同一条恢复任务。

必须验证：

- 只有一个 Worker 成功认领。
- 任务具有租约和认领标识。
- 租约过期后允许其他 Worker 接管。
- 旧 Worker 即使恢复执行，也不能使用过期认领身份写回结果。
- 恢复任务完成后不会再次执行。

建议使用 fencing token：

```text
Worker A claim token = 10
Worker A 暂停或失联

Worker B 接管
claim token = 11

Worker A 恢复
token 10 已失效，禁止写回

Worker B
token 11 有效，可以完成写回
```

只使用租约还不够。旧 Worker 可能在租约过期后恢复运行，fencing token 才能阻止旧执行者覆盖新执行者的结果。

#### 11.9.4 Checkpoint 与 Approval 一致性测试

必须覆盖以下组合：

| Approval | Run              | Checkpoint | 预期                        |
| -------- | ---------------- | ---------- | --------------------------- |
| PENDING  | WAITING_APPROVAL | 存在       | 等待审批                    |
| APPROVED | WAITING_APPROVAL | 存在       | 可以进入恢复流程            |
| REJECTED | 终止或失败       | 存在       | 不执行被拒绝操作            |
| APPROVED | COMPLETED        | 存在       | 不允许重复恢复              |
| APPROVED | WAITING_APPROVAL | 缺失       | 标记异常并进入恢复/人工处理 |
| EXPIRED  | WAITING_APPROVAL | 存在       | 不允许批准后恢复            |

不能仅凭 Approval 状态判断 Graph 是否可以恢复。

恢复前需要校验：

- Run ID 与 thread_id 对应关系。
- Approval 是否属于该 Run。
- Approval 是否仍然有效。
- Checkpoint 是否存在。
- 当前执行 attempt 是否匹配。
- 恢复任务是否仍持有有效认领身份。

#### 11.9.5 Worker 崩溃恢复测试

企业级系统必须测试事务提交和进程崩溃之间的边界。

重点场景：

| 崩溃位置                        | 恢复策略                       |
| ------------------------------- | ------------------------------ |
| Approval 提交前                 | 事务回滚，仍可重新审批         |
| Approval 提交后、恢复任务执行前 | 重新调度持久化恢复任务         |
| 恢复任务认领后                  | 租约过期后重新认领             |
| Graph 恢复后、Tool 执行前       | 根据 Checkpoint 恢复           |
| Tool 执行后、结果持久化前       | 使用 Tool 幂等键查询或对账     |
| Graph 完成后、Run 状态写回前    | 根据执行记录和 Checkpoint 对账 |

最危险的情况是：

```text
外部 Tool 已成功执行
        ↓
Worker 崩溃
        ↓
数据库尚未记录成功
        ↓
Worker 重启
        ↓
再次执行 Tool
```

这可能造成重复创建工单、重复发送通知或重复扣款。

因此必须区分：

- Approval 幂等。
- 恢复任务幂等。
- Tool 执行幂等。

三者解决的是不同层面的问题。

#### 11.9.6 Tool 副作用测试

不要只 mock Tool 返回值，还要验证真实副作用次数。

例如：

```text
Tool 第一次执行
    ↓
外部系统成功创建工单
    ↓
Worker 崩溃
    ↓
恢复执行
    ↓
再次请求相同 Tool
```

预期：

- 外部系统只创建一张工单。
- 相同业务幂等键返回第一次执行结果。
- Agent 能够继续完成 Graph。
- 不产生重复副作用。

对于不支持幂等键的外部系统，需要通过业务唯一约束、执行记录查询或人工对账降低重复风险。

#### 11.9.7 多租户与权限隔离测试

必须覆盖：

- 租户 A 不能查询租户 B 的 Approval。
- 无审批权限用户不能批准。
- 用户不能审批不属于自己租户的 Run。
- Approval ID 不可作为越权访问的依据。
- 恢复任务不能跨租户恢复 Graph。
- SSE 只能推送当前用户有权访问的事件。

建议分别验证 API、数据库查询条件和 SSE 订阅权限，不能只验证页面隐藏按钮。

#### 11.9.8 全链路集成测试

建议建立以下完整测试链路：

```text
创建 Run
   ↓
Worker 领取任务
   ↓
Graph 执行
   ↓
触发 Interrupt
   ↓
持久化 Checkpoint
   ↓
创建 Approval
   ↓
SSE 推送 approval_requested
   ↓
用户批准
   ↓
持久化恢复任务
   ↓
Worker 领取恢复任务
   ↓
恢复原 Graph
   ↓
执行后续 Tool
   ↓
Run 完成
   ↓
SSE 推送最终事件
```

测试应使用真实 PostgreSQL 和 Checkpointer，不能全部用内存替代。

#### 11.9.9 测试分层

| 测试层              | 主要验证                              |
| ------------------- | ------------------------------------- |
| Unit                | 状态转换、权限判断、幂等规则          |
| Service Integration | 事务、行锁、恢复任务认领              |
| Graph Integration   | Interrupt、Checkpoint、Command Resume |
| Worker Integration  | 崩溃恢复、租约、fencing token         |
| API Integration     | 审批接口、权限、重复请求              |
| SSE Integration     | 审批事件、断线重连、事件顺序          |
| E2E                 | 创建 Run 到审批恢复完成的完整链路     |

#### 11.9.10 面试表达

我会重点验证审批系统的并发安全和故障恢复，而不只是 API 是否返回成功。

审批通过使用数据库原子状态转换，恢复任务使用持久化队列、租约和 fencing token 防止重复执行及旧 Worker 写回。Graph 通过 Checkpointer 恢复原执行上下文，同时对外部 Tool 使用独立幂等机制，避免 Worker 崩溃后产生重复副作用。

### 11.10 完整联调与企业级验收

#### 11.10.1 验收目标：验证完整业务闭环

Human-in-the-Loop 不是单独增加一个审批 API，而是让 Agent 在人工介入后，能够安全、可靠地暂停和恢复执行。

完整链路：

```text
用户发起 Run
    ↓
Worker 执行 Graph
    ↓
遇到高风险操作
    ↓
LangGraph interrupt()
    ↓
Checkpoint 持久化
    ↓
创建 Approval
    ↓
Run → WAITING_APPROVAL
    ↓
发送审批事件
    ↓
前端展示待审批任务
    ↓
用户批准 / 拒绝
    ↓
Approval 状态原子转换
    ↓
创建恢复任务
    ↓
Worker 认领恢复任务
    ↓
使用原 thread_id 恢复 Graph
    ↓
继续执行或走拒绝分支
    ↓
Run 最终进入终态
    ↓
RunEvent / SSE / React Timeline 更新
```

验收重点不是每个模块单独能运行，而是所有模块之间的状态和数据保持一致。

#### 11.10.2 核心验收维度

| 模块         | 验收重点                            |
| ------------ | ----------------------------------- |
| Approval     | 状态转换、权限、租户隔离、幂等      |
| Checkpointer | 中断上下文持久化、原 thread_id 恢复 |
| Graph        | 批准继续执行、拒绝不执行高风险操作  |
| Worker       | 恢复任务认领、租约、fencing token   |
| Run          | WAITING_APPROVAL 与最终状态正确转换 |
| Tool         | 重复恢复不重复产生外部副作用        |
| RunEvent     | 审批和执行事件完整、顺序正确        |
| SSE          | 断线重连、历史补偿、重复事件去重    |
| React        | 审批状态与 Run Timeline 正确联动    |
| 数据库       | 事务边界、唯一约束、索引和持久化    |

#### 11.10.3 必须覆盖的端到端场景

**场景一：正常批准**

1. 创建 Run。
2. Graph 执行到人工审批节点。
3. Run 进入 WAITING_APPROVAL。
4. 前端收到审批事件。
5. 用户批准。
6. 恢复任务被创建并执行。
7. Graph 从原 Checkpoint 恢复。
8. Tool 正常执行，Run 最终 COMPLETED。

**场景二：人工拒绝**

1. Graph 进入审批中断。
2. 用户拒绝。
3. Approval 进入 REJECTED。
4. Graph 走拒绝分支或终止分支。
5. 被拒绝的高风险 Tool 不得执行。

**场景三：重复审批请求**

- 相同幂等请求不能产生多条有效恢复任务。
- 已经批准的审批不能被重复转换。
- 并发批准和拒绝只能有一个成功完成状态转换。

**场景四：Worker 崩溃**

- 恢复任务已认领，但 Worker 在执行过程中崩溃。
- 租约到期后，其他 Worker 可以重新认领。
- fencing token 阻止旧 Worker 使用过期所有权继续提交。
- Tool 通过独立幂等机制避免重复副作用。

**场景五：前端刷新与 SSE 断线**

- 刷新页面后重新查询 Approval 和 Run。
- SSE 重连后能够补齐遗漏事件。
- 重复事件不会重复展示。
- API 响应和 SSE 到达顺序不同，不会造成状态回退。

#### 11.10.4 故障注入与并发验收

不能只验证正常流程，还要主动制造故障。

| 故障                            | 预期结果                         |
| ------------------------------- | -------------------------------- |
| 审批请求重复提交                | 幂等返回，不重复创建恢复任务     |
| 两人同时审批                    | 只有一个状态转换成功             |
| Approval 提交后 Worker 崩溃     | 恢复任务最终可重新执行           |
| Checkpoint 不存在               | 拒绝恢复并记录异常               |
| 租约过期后旧 Worker 恢复        | fencing token 阻止旧所有者提交   |
| SSE 中途断开                    | 重连并补齐事件                   |
| Tool 已执行但 Worker 未写回结果 | 通过幂等查询或对账避免重复副作用 |
| Run 被取消时同时发生审批        | 状态转换具有明确的并发胜出规则   |

尤其需要测试数据库事务边界和 Worker 崩溃窗口，不能只靠 Mock 测试。

#### 11.10.5 部署与运行保障

企业级验收还要覆盖部署和运维：

**持久化与部署**

- Checkpointer 使用独立、可靠的持久化存储。
- 初始化和升级 Checkpointer 所需数据库结构。
- API 与 Worker 使用一致的数据库及 Checkpointer 配置。
- 数据库迁移可以重复部署，且有明确的版本管理。
- 不能在每次 Run 执行时重复初始化 Checkpointer。

**运行监控**

- 长时间处于 WAITING_APPROVAL 的 Run。
- 即将超时或已经 EXPIRED 的 Approval。
- 长时间未完成的恢复任务。
- 反复认领、租约过期和恢复失败。
- Checkpoint 缺失或数据不一致。
- Tool 执行结果不确定、需要对账的任务。

**异常处理**

- 恢复失败不能简单地将 Approval 改回 PENDING。
- 已经发生的外部副作用不能通过修改数据库状态撤销。
- 无法确定 Tool 是否执行成功时，需要查询、对账或人工介入。
- 对无法自动恢复的任务保留审计记录和人工处理入口。

#### 11.10.6 最终验收标准

第十一章完成施工后，至少满足：

1. **审批正确性**：权限、租户隔离、幂等和并发状态转换正确。
2. **恢复正确性**：原 Checkpoint、原 thread_id 能够可靠恢复。
3. **执行安全性**：重复恢复不会造成重复外部副作用。
4. **任务可靠性**：恢复任务支持认领、租约、过期重试和 fencing。
5. **状态一致性**：Approval、Run、Checkpoint 和恢复任务之间不存在无法解释的状态冲突。
6. **事件完整性**：RunEvent、SSE 和前端 Timeline 能够反映完整执行过程。
7. **故障恢复**：Worker 崩溃、网络断开和重复请求等场景能够正确处理。
8. **可运维性**：异常任务可监控、可追踪、可审计、可人工处理。

#### 11.10.7 面试表达

企业级 Agent 的 Human-in-the-Loop 不能只通过一个审批接口实现。

我会将审批作为独立业务实体，使用 LangGraph Interrupt 和 Checkpointer 持久化执行上下文，通过事务和可靠任务调度连接审批与恢复执行。

恢复阶段使用原 thread_id，从原 Checkpoint 继续执行，并通过任务租约、fencing token 和 Tool 幂等机制处理 Worker 崩溃、重复请求及并发问题。

同时将 Approval 事件纳入 RunEvent 和 SSE 时间线，让前端能够在刷新、断线重连后恢复真实状态。

最终通过真实数据库集成测试、并发测试、故障注入和端到端联调验证整条链路，而不只是验证单个 API 是否返回成功。

## 12. 业务工具与售后工作流

### 12.1 企业级 Agent Tool 设计与外部业务系统集成

#### 12.1.1 Tool 在企业架构中的职责

Agent Tool 是 LLM 与企业业务系统之间的受控接口。

它负责：

- 定义模型可以执行的业务动作
- 将模型参数转换为后端可验证的输入
- 调用业务服务或外部系统
- 将结果转换为模型可理解的结构化数据

**Tool 不应该成为业务规则的最终执行者。**

推荐调用链：

```text
用户请求
   ↓
LLM 选择 Tool 并生成参数
   ↓
Tool 参数校验
   ↓
身份、租户、资源权限校验
   ↓
业务 Service
   ↓
数据库 / 外部业务系统
   ↓
结构化结果返回 LLM
```

#### 12.1.2 Tool 不应直接操作数据库

不推荐：

```python
@tool
async def get_order(order_id: str):
    return await db.execute(
        "SELECT * FROM orders WHERE id = :id",
        {"id": order_id},
    )
```

推荐：

```python
@tool
async def get_order(
    order_id: str,
    runtime: ToolRuntime[AgentContext],
):
    context = runtime.context

    return await order_service.get_order(
        order_id=order_id,
        tenant_id=context.tenant_id,
        user_id=context.user_id,
    )
```

分层职责：

| 层               | 职责                                         |
| ---------------- | -------------------------------------------- |
| Tool             | 参数校验、上下文提取、调用业务服务、结果转换 |
| Service          | 业务规则、权限校验、事务、数据访问           |
| Repository / ORM | 数据持久化                                   |
| 外部系统 Client  | 对接订单、物流等外部 API                     |

这样可以避免业务规则散落在 Tool 中，也能让普通 API 和 Agent Tool 复用同一套业务逻辑。

#### 12.1.3 身份与租户上下文必须可信

模型生成的参数不可信，不能让模型决定当前用户或租户身份。

错误设计：

```python
@tool
async def get_order(
    order_id: str,
    tenant_id: str,
    user_id: str,
):
    ...
```

模型可能生成其他租户的 `tenant_id`。

正确设计：

```python
context = runtime.context

await order_service.get_order(
    order_id=order_id,
    tenant_id=context.tenant_id,
    user_id=context.user_id,
)
```

核心原则：

- 用户身份来自认证系统。
- 租户身份来自可信请求上下文。
- 资源访问权限由后端重新校验。
- UUID 格式合法不代表用户有权访问。
- Prompt 约束不能替代后端权限校验。

#### 12.1.4 外部业务系统通过 Adapter 隔离

Agent 不应该直接依赖第三方 API 的协议细节。

推荐：

```text
Agent Tool
   ↓
Order Service
   ↓
Order Adapter
   ↓
外部订单系统
```

例如物流查询：

```python
class LogisticsAdapter:
    async def get_tracking(self, tracking_no: str):
        response = await self.client.get(
            f"/tracking/{tracking_no}",
            timeout=5.0,
        )

        response.raise_for_status()
        return response.json()
```

Service 将外部系统的响应转换成内部统一结构：

```python
{
    "tracking_no": "SF123456",
    "status": "IN_TRANSIT",
    "latest_event": {
        "description": "快件已到达转运中心",
        "occurred_at": "2026-12-06T10:30:00Z"
    }
}
```

这样第三方接口更换时，不需要修改 Agent 的 Tool 定义和 Prompt。

#### 12.1.5 Tool 返回值应该结构化

不要把所有结果都拼成自然语言字符串。

不推荐：

```python
return "订单已发货，物流正在运输中"
```

推荐：

```python
return {
    "success": True,
    "data": {
        "order_status": "SHIPPED",
        "tracking_status": "IN_TRANSIT",
    },
    "error": None,
}
```

失败时也返回可识别的结构：

```python
{
    "success": False,
    "data": None,
    "error": {
        "code": "LOGISTICS_TIMEOUT",
        "message": "物流系统暂时不可用",
        "retryable": True,
    }
}
```

结构化结果有利于：

- Agent 判断下一步动作
- 区分业务失败和系统故障
- 记录 Tool 执行审计
- 编写稳定的自动化测试
- 前端展示明确的执行结果

#### 12.1.6 外部 API 的超时与重试边界

外部系统不稳定是常态，不能无限重试。

需要明确：

| 策略            | 设计要求                             |
| --------------- | ------------------------------------ |
| Timeout         | 为单次请求设置明确超时               |
| Retry           | 只对可重试错误进行有限次数重试       |
| Backoff         | 使用指数退避，避免持续冲击下游       |
| Business Error  | 参数错误、订单不存在等不应盲目重试   |
| Circuit Breaker | 下游持续故障时快速失败，保护自身系统 |

注意：

**查询请求通常更容易安全重试，写操作必须先解决幂等问题。**

不能因为一次请求超时，就认定外部系统没有执行成功。对于创建订单、退款等操作，需要使用业务幂等键或外部系统提供的幂等机制，避免重试造成重复副作用。

#### 12.1.7 企业级 Tool 设计原则

1. Tool 是受控业务入口，不是数据库访问入口。
2. 身份、租户和权限来自可信后端上下文。
3. 业务规则统一放在 Service。
4. 外部系统通过 Adapter 隔离。
5. Tool 输入和输出保持结构化。
6. 外部调用必须有超时和有限重试。
7. 写操作必须考虑幂等和副作用。
8. Tool 执行过程需要可观测、可审计。

**面试表达：**

企业级 Agent Tool 不应该直接操作数据库或信任模型提供的身份信息。我们会将 Tool 作为业务服务的受控入口，由可信上下文提供用户和租户身份，业务 Service 统一执行权限校验、业务规则和事务；外部系统则通过 Adapter 隔离协议差异，并为调用设置超时、有限重试和幂等保护。

### 12.2 订单查询与物流查询工具

#### 12.2.1 为什么订单和物流需要独立 Tool

订单系统和物流系统属于不同业务域。

订单系统负责：

- 订单基本信息
- 商品及数量
- 支付状态
- 发货状态
- 订单与运单关联

物流系统负责：

- 运单信息
- 当前物流状态
- 物流轨迹
- 签收信息
- 异常物流事件

推荐设计：

```text
Agent
  ├── get_order_tool
  │      ↓
  │   OrderService
  │      ↓
  │   OrderSystem
  │
  └── get_logistics_tool
         ↓
      LogisticsService
         ↓
      LogisticsAdapter
         ↓
      LogisticsSystem
```

不要将所有业务查询都塞进一个超级 Tool。

独立 Tool 更容易实现权限控制、错误隔离、超时控制和测试。

#### 12.2.2 订单与运单的关联关系

订单与物流不是简单的一对一关系。

实际业务可能存在：

- 一个订单对应一个运单
- 一个订单拆成多个包裹
- 一个订单对应多个运单
- 一个运单包含多个订单（部分物流业务场景）

因此不要直接假设：

```python
order.tracking_no
```

一定存在且只有一个。

建议通过明确的关联模型表达：

```python
class OrderShipment:
    order_id: str
    shipment_id: str
    tracking_no: str
    carrier_code: str
```

订单查询返回：

```json
{
  "order_id": "ORD-10001",
  "status": "SHIPPED",
  "shipments": [
    {
      "shipment_id": "SHP-001",
      "tracking_no": "SF123456",
      "carrier_code": "SF"
    }
  ]
}
```

Agent 应先通过订单服务获取可信的运单关联，再调用物流 Tool。

#### 12.2.3 订单查询 Tool 设计

建议输入：

```python
class GetOrderInput(BaseModel):
    order_id: str
```

Tool 示例：

```python
@tool(args_schema=GetOrderInput)
async def get_order_tool(
    order_id: str,
    runtime: ToolRuntime[AgentContext],
):
    context = runtime.context

    order = await order_service.get_order(
        order_id=order_id,
        tenant_id=context.tenant_id,
        user_id=context.user_id,
    )

    return {
        "success": True,
        "data": order,
        "error": None,
    }
```

注意：

- 不接受模型传入的 tenant_id 和 user_id。
- Service 必须校验资源访问权限。
- 不向 Agent 暴露支付密钥、内部风控信息等敏感字段。
- 返回的数据应经过字段筛选，而不是直接序列化数据库 Model。

#### 12.2.4 物流查询 Tool 设计

建议输入：

```python
class GetLogisticsInput(BaseModel):
    tracking_no: str
    carrier_code: str
```

Tool 示例：

```python
@tool(args_schema=GetLogisticsInput)
async def get_logistics_tool(
    tracking_no: str,
    carrier_code: str,
    runtime: ToolRuntime[AgentContext],
):
    context = runtime.context

    return await logistics_service.get_tracking(
        tracking_no=tracking_no,
        carrier_code=carrier_code,
        tenant_id=context.tenant_id,
        user_id=context.user_id,
    )
```

特别注意：物流查询不能仅凭 tracking_no 就认为用户有权查询。

应通过订单与运单关联验证用户访问权限，避免利用运单号越权查询其他客户的信息。

#### 12.2.5 第三方物流状态统一映射

不同物流供应商可能使用不同状态码。

例如：

| 第三方状态       | 内部标准状态 |
| ---------------- | ------------ |
| ACCEPTED         | PICKED_UP    |
| IN_TRANSIT       | IN_TRANSIT   |
| OUT_FOR_DELIVERY | DELIVERING   |
| DELIVERED        | DELIVERED    |
| EXCEPTION        | EXCEPTION    |

建议统一内部状态枚举：

```python
class LogisticsStatus(str, Enum):
    NOT_CREATED = "NOT_CREATED"
    PICKED_UP = "PICKED_UP"
    IN_TRANSIT = "IN_TRANSIT"
    DELIVERING = "DELIVERING"
    DELIVERED = "DELIVERED"
    EXCEPTION = "EXCEPTION"
    UNKNOWN = "UNKNOWN"
```

映射放在 Adapter 或领域服务中，不应该让每个 Agent Tool 自己维护一套状态转换。

这样更换物流供应商时，不需要修改 Agent 的业务逻辑。

#### 12.2.6 订单查询与物流查询的组合策略

用户问题：

> 我的订单到哪里了？

推荐执行流程：

```text
用户询问订单进度
       ↓
Agent 调用 get_order_tool
       ↓
获取订单信息及运单关联
       ↓
是否存在运单？
   ┌───┴────┐
   否       是
   ↓        ↓
返回未发货   调用 get_logistics_tool
            ↓
         获取物流轨迹
            ↓
         汇总订单与物流信息
            ↓
         Agent 生成自然语言回答
```

不要无条件并行调用两个 Tool。

物流查询依赖订单提供的运单信息，因此通常是有依赖关系的顺序调用。

如果订单存在多个运单，可以根据业务需求查询多个运单，并对部分成功、部分失败进行独立处理。

#### 12.2.7 部分失败与结构化返回

订单查询成功，不代表物流查询一定成功。

例如：

```json
{
  "success": true,
  "data": {
    "order": {
      "order_id": "ORD-10001",
      "status": "SHIPPED"
    },
    "logistics": {
      "status": "UNAVAILABLE",
      "tracking_no": "SF123456"
    }
  },
  "errors": [
    {
      "code": "LOGISTICS_TIMEOUT",
      "retryable": true
    }
  ]
}
```

注意区分以下情况：

| 情况                  | 语义                 |
| --------------------- | -------------------- |
| 订单不存在            | 业务错误             |
| 用户无权访问订单      | 权限错误             |
| 尚未生成运单          | 正常业务状态         |
| 运单不存在            | 业务数据异常或未同步 |
| 物流 API 超时         | 外部系统故障         |
| 物流 API 返回未知状态 | 数据兼容问题         |

不能将所有异常统一转换为空物流状态。

#### 12.2.8 本节工程设计原则

1. 订单 Tool 和物流 Tool 保持业务职责独立。
2. 通过订单—运单关联关系获取物流信息。
3. 身份、租户和资源权限必须由后端校验。
4. 第三方物流状态统一映射为内部枚举。
5. 多运单场景不能假设一对一关系。
6. 查询链路遵循真实数据依赖，不盲目并行。
7. 部分失败不能丢失已经成功获取的数据。
8. 返回结构化结果，区分业务错误和系统错误。

**面试表达：**

订单和物流属于两个独立业务域，我会分别设计订单查询 Tool 和物流查询 Tool，通过订单与运单关联模型建立数据关系。Agent 先获取订单及运单信息，再查询物流系统。第三方物流状态通过 Adapter 统一映射，整个链路由后端执行租户和资源权限校验，同时支持多运单、部分失败和结构化错误返回。

### 12.3 Tool 参数校验、权限、租户与错误处理

#### 12.3.1 Tool 参数校验与权限校验是两回事

Tool 参数来自 LLM，必须视为不可信输入。

参数校验负责：

- 类型是否正确
- 必填字段是否存在
- 字符串长度是否合理
- 枚举值是否合法
- 数值范围是否有效
- 参数之间是否满足业务约束

例如：

```python
class GetOrderInput(BaseModel):
    order_id: str = Field(
        min_length=1,
        max_length=64,
    )
```

但参数合法不代表用户有权访问。

```text
参数校验：order_id 是否合法？
权限校验：当前用户是否可以访问这个订单？
租户隔离：这个订单是否属于当前租户？
```

三个层次必须独立处理。

#### 12.3.2 身份上下文不能由 LLM 提供

错误设计：

```python
@tool
async def get_order(
    order_id: str,
    tenant_id: str,
    user_id: str,
):
    ...
```

模型可以生成任意身份参数。

正确设计：

```python
@tool
async def get_order(
    order_id: str,
    runtime: ToolRuntime[AgentContext],
):
    context = runtime.context

    return await order_service.get_order(
        order_id=order_id,
        tenant_id=context.tenant_id,
        user_id=context.user_id,
    )
```

可信上下文应该来自认证和服务端执行环境，而不是 Prompt 或模型生成的参数。

#### 12.3.3 多租户隔离必须贯穿整个查询链路

不能只在 Tool 入口检查一次租户。

推荐：

```text
认证身份
   ↓
AgentContext
   ↓
Tool
   ↓
Service
   ↓
Repository
   ↓
数据库查询
```

关键查询必须包含租户约束：

```python
stmt = select(Order).where(
    Order.id == order_id,
    Order.tenant_id == tenant_id,
)
```

必要时还要检查用户与订单之间的资源授权关系。

进一步的数据库保护可以使用：

- 复合唯一约束
- 租户字段索引
- PostgreSQL Row Level Security
- 租户级数据访问测试

**不要把 UUID 当作权限控制机制。**

即使订单 ID 全局随机且难以猜测，仍然必须校验租户和资源访问权限。

#### 12.3.4 字段级权限与数据脱敏

有权访问订单，不代表有权访问订单所有字段。

例如：

| 字段         | 普通客服 | 财务人员   |
| ------------ | -------- | ---------- |
| 订单编号     | 允许     | 允许       |
| 商品信息     | 允许     | 允许       |
| 收货人电话   | 脱敏     | 按权限访问 |
| 支付流水     | 禁止     | 允许       |
| 内部风控备注 | 禁止     | 按权限访问 |

推荐在 Service 层根据权限构造 DTO：

```python
return OrderResponse(
    order_id=order.id,
    status=order.status,
    receiver_phone=mask_phone(order.phone),
)
```

不要将完整 ORM Model 直接返回给 LLM。

原因：

- LLM 不应该成为数据权限边界。
- Prompt 无法保证敏感数据不被使用。
- 工具返回内容本身就可能进入模型上下文。

#### 12.3.5 Tool 错误分类

不同错误需要不同处理策略。

| 错误类型     | 示例              | 是否通常可重试             |
| ------------ | ----------------- | -------------------------- |
| 参数错误     | order_id 格式错误 | 否                         |
| 业务错误     | 订单不存在        | 否                         |
| 权限错误     | 无权访问订单      | 否                         |
| 租户错误     | 跨租户资源访问    | 否                         |
| 外部系统错误 | 物流 API 超时     | 视情况                     |
| 限流错误     | HTTP 429          | 通常可以，遵循 Retry-After |
| 系统错误     | 数据库暂时不可用  | 视情况                     |

特别注意：

HTTP 404、403、429、500 不能简单地全部转换成同一种 Tool 错误。

应保留足够的内部错误语义，让 Agent 能判断下一步动作。

#### 12.3.6 统一结构化错误

建议定义统一错误结构：

```python
class ToolError(BaseModel):
    code: str
    message: str
    retryable: bool
    details: dict | None = None
```

返回示例：

```python
{
    "success": False,
    "data": None,
    "error": {
        "code": "LOGISTICS_TIMEOUT",
        "message": "物流服务暂时不可用",
        "retryable": True
    }
}
```

这样 Agent 可以判断：

```text
LOGISTICS_TIMEOUT
    ↓
是否允许重试？
    ↓
是 → 有限重试
否 → 向用户说明问题
```

注意不要让 `retryable=True` 变成无限重试许可，重试次数和退避策略仍然由执行层控制。

#### 12.3.7 内部异常与模型可见错误分离

错误设计：

```python
except Exception as exc:
    return {
        "error": str(exc),
        "traceback": traceback.format_exc(),
    }
```

可能泄露：

- 数据库连接信息
- 内部服务地址
- SQL 和参数
- 文件路径
- 用户隐私
- 系统实现细节

推荐：

```python
try:
    return await service.get_order(...)

except OrderNotFoundError:
    return {
        "success": False,
        "error": {
            "code": "ORDER_NOT_FOUND",
            "message": "未找到该订单",
            "retryable": False,
        },
    }

except ExternalServiceTimeout:
    logger.exception("Order service timeout")

    return {
        "success": False,
        "error": {
            "code": "UPSTREAM_TIMEOUT",
            "message": "业务系统暂时不可用",
            "retryable": True,
        },
    }
```

内部日志记录详细异常，Tool 对外只返回经过控制的错误信息。

#### 12.3.8 安全边界总结

企业级 Tool 至少需要四层防护：

1. **输入层：** Pydantic 参数校验，防止非法输入。
2. **身份层：** 从可信上下文获取用户和租户。
3. **业务层：** Service 校验资源权限和业务规则。
4. **输出层：** 字段过滤、脱敏和安全错误转换。

面试表达：

企业级 Agent Tool 不能信任 LLM 生成的身份参数。我们使用可信认证上下文获取用户和租户，在 Service 和 Repository 层持续执行租户隔离与资源授权，并通过 DTO 控制字段级数据暴露。错误采用统一结构化分类，区分参数、业务、权限和基础设施错误，同时将内部异常日志与模型可见错误分离。

### 12.4 Tool 超时、重试、幂等与审计

#### 12.4.1 Tool 超时与 Run 超时

两者控制范围不同。

| 超时类型     | 控制范围                |
| ------------ | ----------------------- |
| HTTP Timeout | 单次 HTTP 请求          |
| Tool Timeout | 单次 Tool 执行          |
| Node Timeout | 单个 Graph 节点         |
| Run Timeout  | 整个 Agent Run          |
| Worker Lease | Worker 对任务的持有期限 |

推荐：

```text
Agent Run（总预算 60s）
  ├── Tool A（最多 5s）
  ├── Tool B（最多 10s）
  └── Tool C（最多 8s）
```

设计时需要考虑：

- Tool 超时不能无限占用 Worker。
- Run 超时应限制整个执行预算。
- 上游取消应尽可能传播到下游 HTTP 请求。
- 超时后不能直接假设外部操作没有发生。
- 长时间业务操作应考虑异步任务，而不是无限延长同步请求。

#### 12.4.2 重试策略

推荐使用有限次数的指数退避：

[
delay_n = \min(cap,\ base \times 2^n) + jitter
]

例如：

| 尝试次数   | 基础等待时间 |
| ---------- | -----------: |
| 第一次重试 |           1s |
| 第二次重试 |           2s |
| 第三次重试 |           4s |

实际实现还需要加入随机抖动，避免大量请求同时重试。

适合重试：

- 临时网络错误
- 外部服务 502/503/504
- 429 限流（遵循 Retry-After）
- 短暂数据库连接故障

不适合盲目重试：

- 参数错误
- 权限错误
- 订单不存在
- 业务状态不允许
- 明确不可恢复的业务异常

#### 12.4.3 幂等的核心语义

幂等意味着同一个业务操作重复执行，不会产生重复副作用。

例如：

```text
创建退款请求
     ↓
请求成功
     ↓
响应途中网络超时
     ↓
Agent 再次调用
     ↓
服务端识别相同幂等键
     ↓
返回第一次执行结果
```

推荐幂等键：

```python
idempotency_key = (
    f"{tenant_id}:{run_id}:"
    f"{tool_name}:{business_operation_id}"
)
```

注意：实际设计要根据业务操作粒度确定幂等键，不能只依赖随机请求 ID。

#### 12.4.4 幂等键必须稳定且由服务端控制

错误设计：

```python
idempotency_key = str(uuid.uuid4())
```

如果每次重试都生成新键，就无法识别重复请求。

正确原则：

- 同一个业务意图重试时复用同一个幂等键。
- 不同业务意图必须使用不同键。
- 幂等记录必须持久化。
- 幂等判断必须支持并发。
- 相同键但请求参数不同，应拒绝并报告冲突。

可以使用请求指纹：

```python
request_hash = sha256(
    canonical_json(payload).encode()
).hexdigest()
```

数据库保存：

```text
tenant_id
idempotency_key
request_hash
status
result_snapshot
created_at
updated_at
```

通过唯一约束保证并发情况下只能创建一条有效幂等记录。

#### 12.4.5 本地幂等与外部系统幂等

这是非常重要的边界。

假设：

```text
本地数据库
    ↓
调用第三方退款 API
    ↓
第三方退款成功
    ↓
本地进程崩溃
```

此时本地可能没有成功记录，但第三方已经完成退款。

仅靠本地数据库幂等表无法保证外部操作不重复。

推荐：

1. 本地生成并持久化稳定业务幂等键。
2. 调用外部系统时传递该幂等键。
3. 超时后使用相同幂等键查询或重试。
4. 如果外部系统不支持幂等，使用查询、对账或人工处理解决结果不确定性。
5. 完成后将本地业务状态收敛到外部真实结果。

**不能把本地事务与第三方 HTTP 请求当成一个原子事务。**

#### 12.4.6 并发执行保护

同一个业务任务可能被多个 Worker 同时处理。

不能依赖 Python 进程内锁，因为多个 Worker 可能运行在不同进程甚至不同机器。

推荐：

```text
数据库事务
   ↓
原子认领任务
   ↓
分配 lease_token / fencing_token
   ↓
Worker 执行
   ↓
提交结果时验证 token
   ↓
完成任务
```

Fencing Token 用于阻止已经失去租约的旧 Worker 覆盖新 Worker 的执行结果。

即使旧 Worker 因网络延迟恢复，也不能再提交过期执行结果。

#### 12.4.7 Tool 执行审计

企业级系统需要回答：

- 哪个用户触发了 Tool？
- 属于哪个租户？
- 哪次 Run？
- 调用了哪个 Tool？
- 输入参数是什么？
- 执行了几次？
- 是否发生重试？
- 是否产生业务副作用？
- 最终结果是什么？

建议审计字段：

| 字段            | 作用           |
| --------------- | -------------- |
| tenant_id       | 租户隔离       |
| user_id         | 操作主体       |
| run_id          | 关联 Agent Run |
| tool_name       | 工具名称       |
| attempt         | 执行尝试       |
| idempotency_key | 幂等关联       |
| status          | 执行结果       |
| started_at      | 开始时间       |
| finished_at     | 完成时间       |
| error_code      | 失败分类       |

敏感字段必须脱敏或排除，不能为了审计完整性无限制保存个人信息、认证凭据和支付敏感数据。

#### 12.4.8 Tool Event 与审计记录的区别

两者不能混为一谈。

| 维度     | Tool Event                | ToolExecution / 审计                 |
| -------- | ------------------------- | ------------------------------------ |
| 主要目的 | Run Timeline 展示执行过程 | 执行幂等、审计和恢复                 |
| 面向对象 | 前端、Agent 执行观察      | 后端服务、运维、审计                 |
| 数据内容 | 开始、成功、失败等事件    | 输入指纹、幂等键、执行状态、结果快照 |
| 生命周期 | 事件追加                  | 业务状态转换                         |

一个 ToolExecution 可以关联多个事件：

```text
ToolExecution
   ├── tool_started
   ├── tool_retrying
   ├── tool_retrying
   └── tool_completed
```

事件用于观察过程，执行记录用于保证业务正确性。

#### 12.4.9 本节工程原则

1. Tool、HTTP 和 Run 设置不同层级的超时。
2. 重试必须有限次数，并使用指数退避。
3. 不可重试的业务错误不能盲目重试。
4. 幂等键必须稳定、持久化并支持并发。
5. 本地幂等不等于外部系统幂等。
6. 超时后应确认真实业务结果，不能直接重复副作用。
7. Worker 并发执行需要租约和 fencing token。
8. ToolExecution 与 RunEvent 分别承担执行保障和过程观察职责。
9. 审计记录必须关联 Run、用户、租户和业务操作，并保护敏感数据。

**面试表达：**

Agent Tool 的可靠性不能只依靠重试。对于写操作，我会使用服务端持久化幂等记录和稳定业务幂等键，并在外部调用时尽可能传递相同幂等键。遇到超时，先确认外部操作是否已经成功，再决定是否重试。同时通过租约和 fencing token 防止多个 Worker 并发执行或提交过期结果，并将 ToolExecution 与 RunEvent 分离，实现业务幂等、执行审计和过程可观测。

### 12.5 Agent 意图识别与工具路由

#### 12.5.1 意图识别与 Tool 路由的区别

两者不是同一个概念。

**意图识别（Intent Recognition）**

判断用户想完成什么业务目标。

例如：

| 用户表达         | 识别意图 |
| ---------------- | -------- |
| 我的订单到哪里了 | 查询物流 |
| 帮我看看订单信息 | 查询订单 |
| 我要退掉这个订单 | 申请退款 |
| 商品收到后有问题 | 售后处理 |
| 我要投诉         | 投诉升级 |

**Tool Router**

根据识别结果、当前上下文、权限和业务规则，决定：

- 使用哪个 Tool
- 是否需要多个 Tool
- Tool 的执行顺序
- 是否需要先询问用户
- 是否允许执行副作用操作

#### 12.5.2 常见 Tool 路由方式

**方式一：LLM 自主选择 Tool**

```text
用户输入
   ↓
LLM 理解意图
   ↓
从绑定的 Tool 中选择
   ↓
执行 Tool
   ↓
LLM 根据结果继续处理
```

优点：

- 实现简单
- 灵活性高
- 适合工具数量较少的 Agent

缺点：

- 路由受模型输出影响
- 多步骤业务流程不容易严格控制
- 工具数量过多时选择质量可能下降

**方式二：规则路由**

```python
if intent == "query_order":
    return get_order_tool

if intent == "query_logistics":
    return get_logistics_tool
```

优点：

- 路由明确
- 行为可预测
- 适合固定业务流程

缺点：

- 复杂自然语言需要额外意图识别
- 规则数量增加后维护成本较高

**方式三：混合路由**

企业级系统通常更适合混合模式：

```text
用户请求
   ↓
LLM 意图识别
   ↓
业务 Router
   ↓
权限与工具白名单检查
   ↓
选择 Tool / Workflow
   ↓
执行
```

LLM 负责理解自然语言，后端负责约束执行边界。

#### 12.5.3 多 Tool 调用与执行依赖

不是所有 Tool 都可以并行执行。

例如：

用户要求查询订单和物流：

```text
get_order
    ↓
获取 tracking_no
    ↓
get_logistics
    ↓
生成回答
```

两个操作存在数据依赖，必须先查询订单。

而两个独立订单的查询，在权限允许、资源预算充足时可以并行。

判断标准：

| 情况                       | 执行方式           |
| -------------------------- | ------------------ |
| 后一个 Tool 依赖前一个结果 | 顺序执行           |
| 两个查询完全独立           | 可以并行           |
| 两个写操作存在业务依赖     | 顺序执行           |
| 并行操作可能产生冲突       | 需要协调和并发保护 |

#### 12.5.4 多意图请求处理

用户可能一次提出多个需求：

> 帮我查订单状态，如果已经发货，再看看物流到哪里了。

这是一个包含条件和依赖的业务流程：

```text
查询订单
   ↓
订单是否已发货？
   ├── 否 → 返回订单当前状态
   └── 是 → 查询物流
              ↓
           返回物流信息
```

不要简单地把用户输入拆成两个独立 Tool Call。

需要考虑：

- 前置条件
- 执行顺序
- 条件分支
- 部分失败
- 最终结果汇总

复杂业务流程应该逐步从自由 Tool Calling 转向显式 Workflow。

#### 12.5.5 意图不明确时主动澄清

例如：

> 我的订单有问题，帮我处理一下。

可能对应：

- 查询订单
- 申请退款
- 申请换货
- 投诉
- 物流异常

不能随便选择一个副作用 Tool。

推荐：

```text
识别用户意图
    ↓
置信度和信息是否足够？
    ├── 足够 → 继续执行
    └── 不足 → 向用户询问
```

注意：模型的置信度不能代替权限和业务规则校验。

特别是退款、换货、取消订单等操作，必须明确业务目标和必要参数。

#### 12.5.6 对话上下文与业务状态

用户可能连续表达：

```text
用户：帮我查一下订单 ORD-10001。

Agent：订单已经发货。

用户：那帮我看看物流。

Agent：查询物流信息……
```

第二次请求可以复用前面确认的订单标识。

但必须区分：

- 对话上下文：帮助理解用户表达。
- 业务状态：来自数据库或业务服务。
- 权限状态：每次敏感操作重新校验。

不能因为历史对话中出现过某个订单 ID，就认为当前用户始终有权操作该订单。

#### 12.5.7 防止 Tool 无限调用

Agent 可能陷入：

```text
Agent
  ↓
Tool A
  ↓
Agent
  ↓
Tool A
  ↓
Agent
  ↓
Tool A
  ↓
……
```

必须有执行预算：

| 控制项          | 作用                        |
| --------------- | --------------------------- |
| recursion_limit | 限制 Graph 递归执行深度     |
| Tool Call Limit | 限制单次 Run 的工具调用数量 |
| Run Timeout     | 限制整个执行时间            |
| Token Budget    | 控制模型消耗                |
| Retry Limit     | 限制工具重试次数            |

达到限制后，应停止执行并返回安全、明确的结果，不能无限循环。

#### 12.5.8 企业级 Tool Router 推荐架构

```text
             用户请求
                ↓
           Intent Parser
                ↓
           Intent / Context
                ↓
            Tool Router
                ↓
        权限与业务规则校验
                ↓
          Workflow Planner
                ↓
         Tool / Workflow 执行
                ↓
          结果校验与汇总
                ↓
             用户回答
```

核心职责：

| 模块               | 职责                     |
| ------------------ | ------------------------ |
| Intent Parser      | 理解用户业务意图         |
| Tool Router        | 选择允许使用的工具       |
| Permission Service | 校验身份、租户和资源权限 |
| Workflow Planner   | 决定执行顺序和条件分支   |
| Tool               | 执行具体业务动作         |
| Result Handler     | 汇总结果和处理异常       |

#### 12.5.9 本节工程原则

1. 意图识别不等于 Tool 路由。
2. LLM 负责理解，后端负责执行约束。
3. Tool 必须有白名单，不能任意动态执行。
4. 有依赖关系的 Tool 必须按顺序执行。
5. 独立查询可以在满足条件时并行。
6. 多意图请求需要明确业务执行计划。
7. 信息不足时先澄清，不能猜测副作用操作。
8. 历史上下文不能替代当前业务状态和权限校验。
9. 必须设置调用次数、递归深度和时间预算。

**面试表达：**

简单 Agent 可以通过 LLM Tool Calling 自主选择工具，但企业级复杂业务不能完全依赖模型自由决策。我会采用混合路由，由 LLM 负责意图理解，后端根据工具白名单、权限和业务规则确定可执行操作。对于多步骤业务，通过显式 Workflow 管理依赖、条件分支、执行顺序和异常恢复，同时限制 Tool 调用次数与 Run 执行预算。

### 12.6 退款、换货与投诉升级工作流

#### 12.6.1 为什么售后业务需要显式 Workflow

订单查询、物流查询属于信息读取；退款、换货、投诉升级则会改变真实业务状态。

这类操作通常涉及：

- 多个业务系统协作
- 多个状态转换
- 并发与重复请求
- 外部接口不确定结果
- 人工审批
- 失败后的恢复与补偿

因此，不能简单地把退款、换货、投诉升级实现成一个 Tool，然后完全交给 LLM 决定执行顺序。

推荐架构：

```text
用户请求
   ↓
Agent 意图识别
   ↓
业务 Workflow
   ↓
业务资格校验
   ↓
必要时创建审批任务
   ↓
审批通过
   ↓
再次校验业务条件
   ↓
执行外部业务操作
   ↓
确认结果并持久化
   ↓
Run Timeline
```

核心原则：

**LLM 负责理解用户意图，Workflow 负责业务流程，业务 Service 负责最终规则与状态变更。**

#### 12.6.2 退款工作流与状态机

退款不是一次简单的 HTTP 请求，而是一个有明确生命周期的业务流程。

推荐状态：

| 状态              | 含义                     |
| ----------------- | ------------------------ |
| pending           | 退款申请已创建           |
| validating        | 正在校验退款资格         |
| awaiting_approval | 等待人工审批             |
| approved          | 已批准                   |
| processing        | 正在调用支付系统         |
| succeeded         | 退款成功                 |
| failed            | 已确认退款失败           |
| unknown           | 外部执行结果暂时无法确认 |
| rejected          | 审批拒绝                 |
| cancelled         | 申请取消                 |

典型流程：

```text
pending
   ↓
validating
   ├── 不符合条件 → rejected
   ↓
需要审批？
   ├── 是 → awaiting_approval
   │           ↓
   │         approved
   ↓
processing
   ├── 成功 → succeeded
   ├── 明确失败 → failed
   └── 结果未知 → unknown
```

注意：

- `failed` 表示已经确认失败。
- `unknown` 表示尚不能确认外部操作结果。
- `unknown` 不能直接重新发起退款。
- 已成功退款不能再次执行退款。

#### 12.6.3 退款资格与金额计算

退款资格校验至少应考虑：

- 订单是否存在且属于当前租户
- 当前用户是否有退款权限
- 订单是否处于允许退款的状态
- 是否超过退款期限
- 是否存在进行中的退款申请
- 是否存在已经完成的退款

退款金额必须由后端业务 Service 计算。

例如：

```text
可退款金额 =
实际支付金额
- 已成功退款金额
- 其他不可重复退还金额
```

实际规则还需要考虑优惠分摊、部分退款、运费、支付渠道限制等。

**不能让 LLM 自行决定退款金额，也不能直接相信前端传入的金额。**

另外，资格校验和真正执行之间可能发生并发变化。

因此必须在最终执行时再次校验，并使用事务、条件更新或其他并发控制保证状态正确。

#### 12.6.4 外部退款的幂等与不确定结果

退款涉及外部支付系统，存在一个重要问题：

```text
本地发起退款
    ↓
支付平台退款成功
    ↓
本地 Worker 崩溃
    ↓
本地不知道退款是否成功
```

此时如果直接重新请求退款，可能造成重复退款。

正确做法：

1. 创建并持久化稳定的退款业务 ID。
2. 使用该 ID 或其稳定派生值作为外部幂等标识。
3. 发起退款请求。
4. 如果超时或进程崩溃，先查询外部退款结果。
5. 根据查询结果更新本地业务状态。
6. 无法确认时进入 `unknown`，交由对账或恢复流程处理。

注意：

**本地幂等不等于外部幂等。**

必须明确支付供应商是否真正支持幂等键，以及其幂等有效期和查询能力。

#### 12.6.5 换货工作流与库存并发

换货通常包含：

- 原订单及商品资格校验
- 换货商品选择
- 库存检查
- 库存预留
- 必要的人工审批
- 发货或换货履约
- 原商品退回及最终完成

建议建立独立的换货状态机：

```text
requested
   ↓
validating
   ↓
inventory_reserved
   ↓
awaiting_approval（可选）
   ↓
approved
   ↓
fulfilling
   ↓
completed
```

异常状态还需要考虑：

- rejected
- cancelled
- reservation_expired
- failed

库存不能只做普通查询：

```text
查询库存：100
判断库存充足
稍后扣减库存
```

两个并发请求可能同时看到库存充足。

应在创建换货申请时，通过原子库存预留、条件更新或事务控制保证库存不会超卖。

还需要考虑预留过期释放、取消释放，以及履约失败后的库存处理。

#### 12.6.6 投诉升级工作流

投诉升级不只是修改一个字段。

需要根据业务规则判断：

- 投诉类型
- 严重程度
- 是否涉及资金损失
- 是否涉及安全或合规风险
- 是否重复投诉
- 是否需要主管或专员介入
- 是否需要通知其他业务部门

推荐记录：

| 字段             | 说明     |
| ---------------- | -------- |
| complaint_id     | 投诉 ID  |
| severity         | 严重程度 |
| escalation_level | 升级等级 |
| reason           | 升级原因 |
| operator_id      | 操作主体 |
| tenant_id        | 所属租户 |
| created_at       | 创建时间 |

升级操作需要具备权限检查、幂等控制和审计记录。

严重投诉还可以触发人工处理任务，并与 Run Timeline 关联。

#### 12.6.7 与 Human-in-the-Loop 审批机制集成

退款、换货等业务可能需要人工审批。

业务 Workflow 不应该自己实现一套新的审批恢复机制，而应该复用第十一章已有的 Approval、Checkpointer 和 Run 恢复能力。

典型流程：

```text
退款 Workflow
    ↓
检查审批规则
    ↓
创建 Approval
    ↓
Run 暂停
    ↓
人工审批
    ↓
批准
    ↓
恢复原 Run
    ↓
重新校验退款资格
    ↓
执行退款
```

需要特别注意：

- 审批通过只代表人工授权，不代表业务条件永久有效。
- 恢复后必须重新检查订单状态、退款额度等条件。
- 审批拒绝不能继续执行退款。
- 审批超时、撤销等情况沿用已有审批生命周期。
- 业务 Workflow 负责业务步骤，不负责复制底层审批基础设施。

#### 12.6.8 业务 Workflow 的持久化与恢复

不能只依赖 Python 函数中的局部变量保存业务进度。

Worker 可能重启、Run 可能暂停、外部系统可能超时。

因此需要持久化关键业务信息：

- workflow_id
- run_id
- tenant_id
- business_id
- 当前业务阶段
- 外部幂等标识
- 已完成步骤
- 外部执行结果
- 错误与恢复信息

恢复时不能盲目从头执行。

应根据持久化状态判断：

1. 哪些步骤已经完成？
2. 哪些步骤可以安全重试？
3. 哪些步骤需要先查询外部结果？
4. 哪些步骤需要人工介入？
5. 是否需要执行补偿操作？

对于已经成功的外部副作用，不能因为本地状态缺失就再次执行。

#### 12.6.9 事务边界与补偿机制

不要试图使用一个数据库事务包住整个退款或换货流程。

例如：

```text
开启数据库事务
    ↓
调用支付平台
    ↓
等待外部响应
    ↓
更新数据库
提交事务
```

这种做法会长时间占用数据库连接和锁，并且无法真正保证外部系统与本地数据库的原子性。

正确思路：

- 本地状态更新使用短事务。
- 外部调用在事务之外执行。
- 使用持久化业务状态记录执行进度。
- 使用幂等键保护外部副作用。
- 使用恢复任务、对账和补偿机制处理不一致。

补偿不等于简单地把数据库状态改回去。

例如退款成功后发现后续流程失败，不能直接将退款状态改成失败；必须根据业务规则决定是否需要其他补偿业务。

#### 12.6.10 本节架构总结

| 层次             | 职责                           |
| ---------------- | ------------------------------ |
| Agent            | 理解用户意图、选择业务入口     |
| Workflow         | 编排业务步骤和流程状态         |
| Business Service | 校验业务规则、控制状态变更     |
| Adapter          | 对接支付、库存、物流等外部系统 |
| Approval         | 人工审批与 Run 恢复            |
| Persistence      | 保存业务状态和执行进度         |
| Recovery         | 超时恢复、对账、补偿           |
| RunEvent         | 记录执行过程并展示 Timeline    |

**最终原则：Agent 可以提出业务动作，但业务系统必须掌握业务规则、状态转换和副作用执行权。**

#### 12.6.11 面试表达

如果被问到：

“如何设计一个企业级 Agent 退款工作流？”

可以回答：

我会将 Agent 和业务 Workflow 分离。Agent 负责理解用户意图并选择退款入口，Workflow 编排资格校验、审批、退款执行和结果确认。退款金额和资格由后端业务 Service 决定，最终执行前重新校验业务状态。

对于外部支付调用，我会使用持久化业务 ID 和幂等标识，处理超时、重复执行和结果未知等情况。需要人工审批时，复用已有 Approval 和 Checkpointer 恢复机制。整个流程通过持久化状态、恢复任务和对账机制保证进程重启后仍然能够安全恢复。

### 12.7 审批机制与业务工作流集成

#### 12.7.1 核心设计：审批是工作流中的持久化等待点

退款、换货、投诉升级等业务可能需要人工授权。

审批不应该只是一个独立的待办记录，而应该与正在执行的业务 Workflow 关联：

```text
Agent Run
   │
   ▼
业务 Workflow
   │
   ├── 校验业务资格
   │
   ├── 创建 Approval
   │
   ├── 暂停当前 Run
   │
   ▼
等待人工审批
   │
   ├── 拒绝 → Workflow 终止或进入拒绝分支
   │
   └── 批准 → 创建 RecoveryTask
                  │
                  ▼
              恢复原 Run
                  │
                  ▼
              重新校验业务条件
                  │
                  ▼
              执行业务操作
```

核心原则：

- Approval 负责授权决策。
- Workflow 负责业务流程和业务状态。
- RecoveryTask 负责可靠地恢复执行。
- RunEvent / Timeline 负责记录执行过程。

不能让 Approval 直接承担退款、换货等业务状态管理。

#### 12.7.2 审批申请必须绑定可信业务快照

创建审批时，应保存经过服务端校验的业务参数快照，而不是直接信任模型生成的参数。

例如退款审批：

```json
{
  "order_id": "order_123",
  "refund_amount": 199.00,
  "currency": "CNY",
  "reason": "商品质量问题",
  "tenant_id": "tenant_001",
  "run_id": "run_001"
}
```

快照需要绑定：

- 租户和业务对象。
- 原始 Run 与 Workflow。
- 经过校验的业务参数。
- 审批策略及必要的风险信息。

审批人看到的内容，必须与后续实际执行的业务参数一致。

不能出现审批人批准退款 199 元，恢复执行时却使用了 299 元的情况。

#### 12.7.3 审批通过后必须重新校验业务资格

审批通过只代表获得了授权，不代表业务条件永远有效。

例如：

1. 申请退款时，订单满足退款条件。
2. 审批人在一段时间后批准。
3. 期间订单已经发生变化，或退款资格已经失效。
4. Workflow 恢复执行。

恢复后必须重新校验：

- 订单当前状态。
- 可退款金额。
- 是否已经退款。
- 是否存在其他冲突操作。
- 当前业务对象是否仍属于原租户。

校验失败就终止或转入人工处理，不能为了完成审批而强行执行。

**审批授权和业务资格是两个独立条件，执行前必须同时满足。**

#### 12.7.4 审批幂等与业务幂等必须分层

需要区分三种幂等：

| 层级          | 防止的问题                |
| ------------- | ------------------------- |
| Approval 幂等 | 重复提交审批、重复审批    |
| Recovery 幂等 | Worker 重启后重复恢复 Run |
| 业务操作幂等  | 重复退款、重复创建换货单  |

例如：

```text
approval_id = approval_123
recovery_task_id = recovery_123
business_idempotency_key = refund:order_123:request_456
```

即使 RecoveryTask 被重复投递，退款 Service 也必须依靠稳定的业务幂等标识避免重复退款。

如果支付服务支持幂等键，还应将同一个业务幂等键传递给外部支付系统。

注意：本地幂等不能保证外部支付请求一定只执行一次。遇到超时、结果未知时，需要查询外部交易结果或进行对账，不能直接换一个幂等键重试。

#### 12.7.5 Approval 与 RecoveryTask 必须保证事务一致性

审批通过通常需要同时完成：

1. 将 Approval 更新为 approved。
2. 创建 RecoveryTask。

这两个操作必须处于同一个数据库事务中：

```text
BEGIN

UPDATE approvals
SET status = 'approved'
WHERE id = :approval_id
  AND status = 'pending';

INSERT INTO recovery_tasks (...);

COMMIT
```

实际实现还需要检查 UPDATE 影响行数，确保只有一个并发请求能够完成审批。

如果审批状态更新成功，但 RecoveryTask 创建失败，就会产生：

```text
Approval = approved
RecoveryTask = 不存在
```

系统无法恢复原 Run。

因此不能把两个操作拆成互不关联的独立提交。

#### 12.7.6 业务状态变化与重新授权

审批快照不是永久有效的业务授权。

恢复时需要判断当前业务对象是否发生了实质变化：

- 仅有无关字段变化：可以按业务规则继续。
- 退款金额发生变化：通常需要重新审批。
- 审批对象发生变化：需要重新审批。
- 业务风险等级提升：按策略重新审批。
- 原审批已经过期或撤销：不能继续使用。

如果需要重新授权，应创建新的审批记录，并明确关联原审批或原业务请求。

不能偷偷修改原审批快照，让旧审批变成对新参数的授权。

#### 12.7.7 多个审批步骤与 Workflow 持久化

复杂售后流程可能存在多个审批节点：

```text
退款资格校验
    │
    ▼
客服主管审批
    │
    ▼
财务审批
    │
    ▼
支付退款
    │
    ▼
完成
```

Workflow 必须持久化当前进度，例如：

```text
workflow_id
business_id
current_step
workflow_status
approval_id
last_completed_step
```

Worker 重启后，应根据持久化状态继续，而不是从头执行所有步骤。

每个步骤都应明确：

- 输入和输出。
- 成功条件。
- 失败处理。
- 是否允许重试。
- 是否需要补偿。
- 是否需要人工介入。

#### 12.7.8 Timeline 只记录过程，不代替业务状态

Run Timeline 可以记录：

```text
refund_requested
approval_created
approval_approved
workflow_resumed
refund_executed
refund_completed
```

但退款是否成功，仍然由退款业务模型和支付结果决定。

不能通过 Timeline 中出现了 `refund_completed`，就认定数据库里的退款状态一定是成功。

事件用于观察、追踪和排查；业务模型才是业务状态的权威来源。

#### 12.7.9 关键异常与恢复场景

| 场景                   | 正确处理                   |
| ---------------------- | -------------------------- |
| 重复提交审批           | Approval 幂等              |
| 两人同时审批           | 条件更新、并发控制         |
| 批准后恢复任务创建失败 | 同一事务回滚               |
| RecoveryTask 重复投递  | Recovery 幂等              |
| Worker 恢复后再次崩溃  | 从持久化 Workflow 状态恢复 |
| 订单状态发生变化       | 恢复后重新校验             |
| 退款请求超时           | 查询外部结果、对账         |
| 审批过期或撤销         | 禁止恢复执行               |
| 业务参数发生变化       | 重新授权                   |

#### 12.7.10 测试重点

至少覆盖：

1. 审批通过后能够恢复原 Run，而不是创建一个无关的新 Run。
2. 重复批准不会创建多个有效恢复任务。
3. 并发审批只有一个请求成功。
4. Approval 更新与 RecoveryTask 创建具备事务一致性。
5. 恢复后业务资格重新校验。
6. 业务参数变化后不能沿用旧审批。
7. Worker 重启后 Workflow 能从正确步骤继续。
8. 重复恢复不会造成重复退款。
9. 审批拒绝、过期、撤销均不能执行原业务操作。
10. Timeline 事件与真实业务状态保持语义一致。

#### 12.7.11 面试表达

企业级 Agent 的人工审批不能只设计成一个待办事项，而应该把审批作为持久化业务 Workflow 的等待节点。审批记录绑定经过服务端校验的业务快照，批准后通过事务创建恢复任务，再恢复原 Run。恢复执行时必须重新校验业务资格，并依靠审批幂等、恢复幂等和业务幂等防止重复操作。审批状态、业务状态和执行事件各自有明确边界，才能保证人工介入后的流程可恢复、可审计、可追踪。

#### 12.7.12 本节完成标准

- Approval 与业务 Workflow 职责分离。
- 审批绑定可信业务快照和业务对象。
- 审批批准与 RecoveryTask 创建事务一致。
- 恢复原 Run，并重新校验业务条件。
- 业务参数变化时支持重新授权。
- 多步骤 Workflow 能持久化并恢复。
- 审批、恢复、业务操作分别具备幂等保护。
- 关键异常路径具备自动化测试。

### 12.8 Tool Event 与 Run Timeline 联动

#### 12.8.1 ToolExecution 与 RunEvent 的职责边界

两者关注点不同：

| 对比     | ToolExecution                   | RunEvent                              |
| -------- | ------------------------------- | ------------------------------------- |
| 核心职责 | 记录一次工具执行                | 记录 Run 的过程变化                   |
| 关注对象 | Tool 调用、参数、结果、执行状态 | Run 状态、Tool 调用、审批、恢复等事件 |
| 主要用途 | 幂等、审计、执行结果追踪        | Timeline 展示、SSE 推送、事件重放     |
| 数据定位 | 执行记录                        | 过程事件流                            |

不能直接把 ToolExecution 当作 Timeline 的数据来源：

- 一次执行可能产生多个过程事件。
- Timeline 还包含非 Tool 事件，例如 Run 状态变化、审批和恢复。
- 执行记录面向系统审计，RunEvent 面向过程表达与事件消费。

#### 12.8.2 Tool 执行与事件记录的一致性

需要避免这种情况：

1. ToolExecution 已经成功提交。
2. RunEvent 写入失败。
3. 数据库显示工具执行成功，但 Timeline 永远缺少成功事件。

如果两者位于同一个数据库，且业务边界允许，应在同一事务内提交执行状态和对应事件。

如果事件需要投递到外部消息系统，可以采用 Outbox 模式：

1. 业务事务同时写入 ToolExecution 和 Outbox 事件。
2. 独立投递任务读取 Outbox。
3. 投递成功后标记已发送。
4. 消费端通过事件唯一键实现幂等。

不要先提交业务结果，再依赖一次不可靠的内存回调写事件。

#### 12.8.3 事件唯一键与重复执行

Agent 可能因为重试、恢复或网络异常再次进入同一工具调用。

因此，不能简单地认为每次执行都应该新增一条相同的 Timeline 成功事件。

应为事件设计稳定唯一键，并在持久化层建立唯一约束。

例如：

- `run_id`
- `event_type`
- `tool_call_id` 或稳定的业务事件标识

具体唯一键应根据事件语义确定，不能只使用时间戳。

注意区分：

- **执行幂等**：避免同一业务操作重复产生副作用。
- **事件幂等**：避免同一逻辑事件被重复持久化或展示。

两者必须分别保证。

#### 12.8.4 seq 与事件顺序

同一个 Run 的事件需要有可靠的排序依据。

建议由服务端为每个 Run 分配单调递增的 `seq`：

```text
Run A:
seq=1  run_started
seq=2  tool_started
seq=3  tool_completed
seq=4  run_completed
```

不要使用客户端接收时间或普通时间戳作为唯一排序依据：

- 多个事件可能具有相同时间戳。
- 并发执行可能导致事件到达顺序不同。
- 网络延迟会改变客户端看到事件的顺序。

`seq` 应由服务端可靠分配，并在并发写入时保证同一 Run 内不冲突。

#### 12.8.5 SSE 重连与事件补齐

SSE 断线后，客户端不能假设自己已经收到全部事件。

可靠恢复流程：

1. 客户端保存最后一个已确认的 `seq`。
2. 重连时携带该游标。
3. 服务端从持久化事件中查询后续事件。
4. 按 `seq` 顺序补齐。
5. 再继续接收实时事件。

前端合并事件时也必须幂等，避免重放事件重复插入 Timeline。

**SSE 是传输通道，持久化 RunEvent 才是恢复依据。**

#### 12.8.6 部分成功与结构化事件

一个 Tool 可能只完成部分工作。

例如订单查询成功，但物流服务暂时不可用。

不要把整个结果简单标记为成功或失败，导致模型和用户无法判断哪些信息可信。

应使用结构化结果表达：

```json
{
  "status": "partial_success",
  "order": {
    "status": "success",
    "data": {}
  },
  "logistics": {
    "status": "failed",
    "error_code": "PROVIDER_UNAVAILABLE"
  }
}
```

Timeline 应表达实际发生的结果，不能为了展示简洁而掩盖部分失败。

同时，事件内容必须遵循字段脱敏规则，不应把密码、令牌、完整支付信息或不必要的个人信息写入事件流。

#### 12.8.7 Timeline 不是业务状态的权威来源

RunEvent 描述过程，不代表业务系统最终状态。

例如：

```text
Timeline：refund_completed
退款业务表：processing
支付系统：unknown
```

不能仅凭 Timeline 就认定退款成功。

权威性应按业务域确定：

- 退款状态：退款业务模型及支付系统确认结果。
- 订单状态：订单业务系统。
- 审批状态：Approval 模型。
- Run 执行状态：Run 状态模型。

出现冲突时，应以对应业务域的权威状态为准，排查事件写入、事务边界和状态转换问题。

#### 12.8.8 必须覆盖的测试

| 场景                                  | 验证重点                 |
| ------------------------------------- | ------------------------ |
| ToolExecution 成功、RunEvent 写入失败 | 不产生执行与事件不一致   |
| 同一逻辑事件重复写入                  | 唯一键和持久化幂等       |
| 同一 Run 并发写事件                   | seq 不冲突且可排序       |
| SSE 断线后重连                        | 根据游标补齐遗漏事件     |
| 重放已有事件                          | 前端不重复展示           |
| Tool 部分成功                         | 各子结果状态表达准确     |
| 事件包含敏感字段                      | 脱敏生效                 |
| Timeline 与业务状态冲突               | 不以事件覆盖权威业务状态 |

#### 12.8.9 本节工程结论

企业级 Run Timeline 不是简单地把 Tool 日志展示出来，而是建立一套可靠的过程事件系统：

1. ToolExecution 和 RunEvent 职责分离。
2. 执行结果与事件记录保持事务一致性。
3. 事件唯一键保证重复写入安全。
4. 服务端 `seq` 保证同一 Run 的顺序。
5. SSE 通过持久化游标实现断线恢复。
6. 部分成功、失败和敏感数据必须结构化处理。
7. Timeline 只表达过程，不取代业务域权威状态。

**面试表达：**

我会将 ToolExecution 作为工具执行与幂等审计记录，将 RunEvent 作为 Run 过程事件流。通过事务或 Outbox 保证事件可靠落库，以稳定事件键实现幂等，以服务端 seq 保证顺序，并通过 SSE 游标重放恢复断线期间遗漏的事件。Timeline 只负责过程表达，业务最终状态仍以对应业务域的数据模型为准。



### 12.9 全链路测试与业务验收

#### 12.9.1 全链路验收的目标

全链路测试不是简单验证 API 返回 200，也不是确认 Agent 能调用 Tool。

真正需要验证的是：

1. 用户请求能被正确识别和路由。
2. Tool 能在正确的租户和权限范围内访问业务数据。
3. 业务状态按照状态机正确变化。
4. 外部副作用具备幂等、超时和结果对账能力。
5. 高风险操作能够暂停、审批并安全恢复。
6. 失败后能够恢复、补偿或进入人工处理。
7. RunEvent、SSE、Timeline 与业务状态保持可解释的一致性。

核心原则：

**测试必须验证真实业务结果，而不只是验证调用链路。**

#### 12.9.2 按层次组织测试

| 测试层级       | 主要验证内容                                     |
| -------------- | ------------------------------------------------ |
| 单元测试       | 参数校验、权限规则、状态转换、金额计算、错误分类 |
| 数据库集成测试 | 租户隔离、事务边界、唯一约束、并发更新           |
| Tool 集成测试  | Tool → Service → Adapter 的真实调用边界          |
| Workflow 测试  | 多步骤执行、失败恢复、补偿、状态持久化           |
| 审批恢复测试   | 暂停、审批、恢复、二次校验、重复提交             |
| SSE 测试       | 历史补齐、断线重连、事件去重、游标连续性         |
| 端到端测试     | 用户请求到最终业务状态的完整链路                 |

不要用大量 Mock 的测试替代关键数据库和并发集成测试。

#### 12.9.3 租户隔离与权限测试

至少验证：

- 租户 A 无法读取、修改租户 B 的订单。
- 租户身份来自可信服务端上下文，而不是模型参数。
- Repository 查询始终包含租户条件。
- Tool 权限校验不能只依赖前端隐藏按钮。
- 字段级权限和敏感信息脱敏在服务端执行。
- 跨租户访问不能通过猜测订单号、运单号或业务 ID 绕过。

重点测试：使用真实数据库记录，分别构造不同租户的数据，验证查询和写入边界。

#### 12.9.4 外部副作用与幂等测试

支付、退款、物流创建等外部操作必须重点测试：

- 相同幂等键重复请求，不产生重复副作用。
- 不同业务操作不能错误复用同一个幂等键。
- 本地事务失败时，不会错误地认为外部操作也失败。
- 请求超时但外部系统可能已执行时，进入 `unknown` 状态。
- 对 `unknown` 结果使用原幂等身份查询或对账，不能直接换新键重试。
- 外部系统明确失败后，才根据错误类型决定是否重试。

**超时不等于失败。**

对于无法确认结果的外部副作用，必须先确认结果，再决定下一步。

#### 12.9.5 审批与恢复测试

审批测试不能只验证“批准后恢复成功”。

还必须覆盖：

1. 审批前业务条件发生变化。
2. 审批通过后，订单状态发生变化。
3. 审批快照中的金额或业务对象发生变化。
4. 重复提交审批请求。
5. 多个 Worker 同时尝试恢复。
6. 恢复过程中再次触发审批。
7. 审批过期、撤销或拒绝。
8. 恢复任务租约过期后被其他 Worker 接管。

关键规则：

**审批通过只代表授权，不代表业务条件永久有效。**

恢复执行时必须重新校验业务资格、金额、对象状态和权限。若关键参数变化，需要重新授权。

#### 12.9.6 多步骤 Workflow 与补偿测试

退款、换货、投诉升级都不是单个 Tool 调用，而是多个业务步骤组成的 Workflow。

例如换货：

```text
检查换货资格
    ↓
预留库存
    ↓
创建换货单
    ↓
创建物流任务
    ↓
完成换货
```

测试必须覆盖每一步失败：

- 预留库存失败：不能继续创建换货单。
- 换货单创建失败：释放已预留库存。
- 物流创建失败：保留可恢复状态，按业务规则重试或补偿。
- Worker 重启：从持久化进度继续，不能重复执行已完成的副作用。
- 补偿失败：记录明确状态，进入人工处理。

补偿不是简单回滚数据库，而是针对已经发生的外部业务副作用执行新的反向业务操作。

#### 12.9.7 ToolExecution 与 RunEvent 一致性测试

两者职责不同：

| 数据          | 职责                                   |
| ------------- | -------------------------------------- |
| ToolExecution | 工具执行身份、幂等、结果快照和执行状态 |
| RunEvent      | 面向 Run Timeline 的过程事件和顺序     |
| 业务模型      | 订单、退款、换货等业务事实             |

需要重点测试：

- ToolExecution 成功，但 RunEvent 写入失败。
- RunEvent 写入成功，但业务事务回滚。
- 同一个逻辑事件被重复投递。
- 并发事件写入时 seq 不重复、不乱序。
- 事件重放时不产生重复 Timeline 项。
- 事件缺失时可以通过 Outbox 或补偿机制恢复。

推荐使用事务 Outbox，或者提供等价的可靠补偿机制。

同时需要稳定的逻辑事件唯一键，例如：

```text
run_id + attempt + tool_id + event_type
```

`(run_id, seq)` 只能标识事件流中的位置，不能完全替代逻辑事件身份。

#### 12.9.8 SSE 与前端 Timeline 测试

前端和后端必须验证同一条事件流：

1. 首次进入页面，能够加载历史事件。
2. SSE 断开后能够从最后一个 seq 继续。
3. 历史事件和实时事件合并后不会重复。
4. 不同 Run 的事件不会混入当前 Timeline。
5. 相同 seq 但内容冲突时能够识别异常。
6. 事件缺失时能够通过历史补齐恢复。
7. Timeline 展示的成功状态不能覆盖业务模型中的失败状态。

**Timeline 是过程视图，不是业务事实来源。**

如果 Timeline 显示退款完成，但退款业务记录仍处于处理中，应以业务模型和支付系统的权威结果为准，并排查事件一致性问题。

#### 12.9.9 故障注入与并发验收

企业级测试必须主动制造故障，而不是只测试正常路径。

建议注入：

- 外部 API 超时、连接失败和返回异常。
- 数据库事务提交失败。
- Worker 在业务步骤中途退出。
- SSE 断线和重复投递。
- 审批重复提交。
- 多 Worker 并发恢复。
- 租约过期和 fencing token 失效。
- 外部系统成功、本地状态更新失败。
- Outbox 投递失败和重复投递。

重点观察最终状态是否正确、是否产生重复副作用、是否可以恢复，以及是否留下可追踪的审计记录。

#### 12.9.10 企业级验收标准

| 验收维度   | 通过标准                                     |
| ---------- | -------------------------------------------- |
| 业务正确性 | 状态机和业务规则正确                         |
| 安全性     | 租户、权限、敏感字段边界有效                 |
| 幂等性     | 重试和并发不产生重复副作用                   |
| 可恢复性   | Worker 重启后可恢复或进入明确人工处理状态    |
| 审批安全   | 恢复前重新校验业务条件                       |
| 事件可靠性 | 事件可重放、去重，缺失可恢复                 |
| 可观测性   | 每次执行可关联 Run、Tool、业务对象和审计记录 |
| 测试可信度 | 关键路径有真实数据库、并发和故障注入测试     |

#### 12.9.11 本章最终结论

第十二章建立的是 Agent 接入真实售后业务系统时必须具备的工程设计能力：

- Tool 是业务系统的受控入口。
- Service 和业务模型负责业务规则与状态。
- Adapter 隔离外部系统差异。
- ToolExecution 管理执行身份与幂等。
- Approval 和 Recovery 管理人工授权与安全恢复。
- Workflow 管理多步骤业务过程。
- RunEvent 和 SSE 提供可追踪的执行过程。
- 业务模型始终是业务事实来源。

**Agent 负责理解和编排，业务系统负责约束和执行。**

完成本节意味着第十二章的知识学习和架构审查完成，不代表订单、物流、退款、换货、投诉等业务功能已经全部编码落地。

后续实施必须在现有基础设施上按业务域建设，并通过真实数据库、外部系统模拟、并发和故障注入完成验收。

## 13. RAG 知识库系统

### 13.1 RAG 系统架构与整体流程

#### 13.1.1 为什么售后 Agent 需要 RAG

现有售后 Agent 已经具备订单查询、物流查询、退款、换货等业务 Tool。

但还有一类问题无法仅靠业务 Tool 解决：

- 用户询问：购买 30 天后还能申请退款吗？
- 用户询问：商品拆封后是否支持退货？
- 用户询问：不同商品类别的保修期限是什么？
- 用户询问：优惠活动与退款金额如何计算？

这些问题依赖企业内部的售后政策、产品说明、服务规范等知识文档。

LLM 自身知识存在局限：

1. 不知道企业内部最新政策。
2. 可能生成看似合理但实际错误的政策。
3. 无法保证回答具有可追溯的依据。
4. 企业知识更新后，无法自动同步到模型知识中。

RAG（Retrieval-Augmented Generation，检索增强生成）就是为了解决这些问题。

核心思想：

**先从外部知识库检索相关内容，再将检索结果交给 LLM，让模型基于真实资料生成答案。**

#### 13.1.2 RAG 的核心架构与组件

RAG 主要由六个部分组成：

1. Document：原始知识文档。
2. Parser：文档解析器，提取文本内容。
3. Chunker：文本切片器，将长文档拆分成较小片段。
4. Embedding：将文本转换成向量。
5. Vector Store：存储向量和对应的文本、元数据。
6. Retriever：根据用户问题检索相关 Chunk。

整体架构：

```text
            离线知识入库流程

原始文档
   ↓
文档解析 Parser
   ↓
文本切片 Chunker
   ↓
生成 Embedding
   ↓
写入 Vector Store
   ↓
       知识库


            在线问答流程

用户问题
   ↓
问题 Embedding
   ↓
Retriever 检索
   ↓
相关 Chunk
   ↓
构造 Agent 上下文
   ↓
LLM 生成回答
   ↓
返回答案 + 引用来源
```

注意：

RAG 不是重新训练 LLM，而是在推理时为 LLM 提供外部知识。

#### 13.1.3 离线索引与在线检索的职责划分

RAG 有两条独立但相互关联的流程。

**一、离线索引流程（Indexing Pipeline）**

负责把企业文档变成可检索的知识数据。

主要工作：

- 文档上传与存储
- 文档解析
- 文本切片
- 元数据提取
- Embedding 生成
- 向量数据入库

这条流程通常在文档上传、更新或重新索引时执行，不应该在每次用户提问时重复执行。

**二、在线检索流程（Retrieval Pipeline）**

负责根据用户问题找到相关知识。

主要工作：

- 接收用户问题
- 生成 Query Embedding
- 执行向量检索
- 应用租户和文档权限过滤
- 返回相关 Chunk
- 构造模型上下文

这条流程发生在用户每次发起知识查询时。

两条流程必须分离，否则会造成重复解析、重复计算 Embedding 和不必要的性能开销。

#### 13.1.4 RAG 在现有 Agent 架构中的位置

RAG 不应该替代现有业务 Tool，而应该作为一种新的知识查询能力接入 Agent。

两者职责不同：

| 能力      | 负责内容                     | 示例                       |
| --------- | ---------------------------- | -------------------------- |
| 业务 Tool | 查询、操作结构化业务数据     | 查询订单、申请退款         |
| RAG       | 检索非结构化企业知识         | 查询退款政策、保修规则     |
| LLM       | 理解意图、组织决策与生成回答 | 根据订单和政策解释退款资格 |

例如：

用户问：

「我的订单已经超过 15 天了，还能退款吗？」

Agent 可以：

1. 调用订单 Tool 查询购买时间和订单状态。
2. 调用 RAG 查询当前退款政策。
3. 将订单信息与政策依据交给 LLM。
4. 由 LLM 组织回答。
5. 如果需要执行退款，再走现有退款 Tool 和审批流程。

**关键设计原则：RAG 提供知识依据，业务 Tool 提供真实业务数据和操作能力，LLM 负责协调与表达。**

#### 本节核心总结

- RAG 解决企业私有知识和外部知识检索问题。
- Indexing Pipeline 负责文档入库。
- Retrieval Pipeline 负责在线检索。
- RAG 不等于模型训练。
- RAG 不替代业务 Tool。
- 企业级 RAG 必须考虑权限过滤、版本管理和引用溯源。

### 13.2 文档摄取与解析

#### 13.2.1 知识文档的数据来源与格式

企业 RAG 的知识来源通常包括：

- PDF：售后政策、产品说明书。
- DOCX：企业制度、服务规范。
- Markdown：技术文档、知识库文章。
- TXT：纯文本知识。
- HTML：企业内部网页。

不同格式需要不同的解析器，但最终都应该转换为统一的内部文档结构。

建议统一输出：

```python
class ParsedDocument:
    document_id: str
    filename: str
    content: str
    metadata: dict
```

这样后续 Chunker 不需要关心原始文件格式。

#### 13.2.2 文档上传与存储

文档上传不能只保存文件内容，还需要建立数据库记录。

建议区分三个概念：

**1. Document**

表示一份逻辑知识文档。

例如：《售后退款政策》。

**2. DocumentVersion**

表示该文档的某个具体版本。

例如：

- v1：2026 年 1 月退款政策。
- v2：2026 年 6 月退款政策。

**3. 原始文件**

实际存储的 PDF、DOCX 等文件，可以放在本地存储或对象存储中。

建议文档记录至少包含：

| 字段               | 作用             |
| ------------------ | ---------------- |
| id                 | 文档 ID          |
| tenant_id          | 租户 ID          |
| name               | 文档名称         |
| file_key           | 原始文件存储位置 |
| file_hash          | 文件内容哈希     |
| mime_type          | 文件类型         |
| current_version_id | 当前有效版本     |
| created_at         | 创建时间         |

注意：

数据库保存文件元数据和存储引用，不建议把大型文件直接作为普通数据库字段处理。

#### 13.2.3 文档解析与文本提取

解析器负责把不同格式转换成统一文本。

例如：

```text
refund_policy.pdf
       ↓
PDF Parser
       ↓
提取文本
       ↓
统一文本结构
       ↓
交给 Chunker
```

解析时需要关注：

1. 文本提取是否完整。
2. 页面顺序是否正确。
3. 标题和段落是否保留。
4. 表格内容是否丢失。
5. 是否存在扫描图片，需要 OCR。
6. 文件是否损坏或加密。

特别注意：

**解析成功不等于内容质量合格。**

例如 PDF 中存在表格，解析器可能只提取文字，却丢失行列关系，导致退款条件和对应说明错位。

因此解析结果需要经过基本校验。

#### 13.2.4 文档版本与处理状态管理

建议把文档生命周期设计成明确的状态机。

```text
UPLOADED
    ↓
PENDING
    ↓
PROCESSING
    ↓
PARSED
    ↓
INDEXED
```

异常分支：

```text
PROCESSING
    ↓
FAILED
    ↓
RETRY
    ↓
PROCESSING
```

状态含义：

| 状态       | 含义                   |
| ---------- | ---------------------- |
| UPLOADED   | 原始文件已保存         |
| PENDING    | 等待后台处理           |
| PROCESSING | 正在解析或索引         |
| PARSED     | 文本解析完成           |
| INDEXED    | Chunk 和向量已成功写入 |
| FAILED     | 处理失败               |

实际项目中还可以细分 PARSING、CHUNKING、EMBEDDING、INDEXING，方便排查具体失败阶段。

版本管理必须保证：

- 新版本处理完成前，旧版本仍然可用。
- 新版本成功索引后，再切换当前有效版本。
- 旧版本不能意外参与正常检索。
- 失败版本不能覆盖正常版本。

这本质上是一个版本发布过程，而不是简单覆盖文件。

#### 13.2.5 文档解析异常与失败恢复

文档处理通常包含多个耗时步骤：

```text
保存文件
  ↓
解析文档
  ↓
文本切片
  ↓
生成 Embedding
  ↓
写入向量数据库
```

不能简单地把整个流程放在上传 HTTP 请求中同步执行。

推荐架构：

```text
Frontend
   ↓
Upload API
   ↓
保存原始文件
   ↓
创建 Document / Version
   ↓
创建处理任务
   ↓
返回任务 ID

后台 Worker
   ↓
领取任务
   ↓
解析文档
   ↓
切片
   ↓
生成 Embedding
   ↓
写入向量库
   ↓
更新处理状态
```

工程上需要特别关注：

**一、任务幂等**

同一个任务重复执行，不应该产生重复 Chunk 或重复索引。

可以使用 document_version_id 作为业务关联，并为 Chunk 建立稳定标识。

**二、失败重试**

需要区分：

- 临时错误：网络异常、Embedding 服务超时，可以重试。
- 永久错误：文件损坏、格式不支持，不应该无限重试。

**三、任务状态一致性**

不能出现：

- 数据已经写入向量库，但数据库显示失败。
- 数据库显示 INDEXED，但向量数据并不存在。

可以通过任务状态、事务边界、幂等写入和补偿清理机制保证最终一致性。

**四、资源限制**

文件处理需要限制：

- 文件大小。
- 页面数量。
- 解压后文件大小。
- 解析耗时。
- 单任务内存占用。

还需要校验文件类型，不能只信任客户端提供的 MIME 类型。

#### 本节核心总结

1. 原始文件、逻辑文档和文档版本是不同概念。
2. 不同文件格式最终统一转换为文本结构。
3. 上传成功不代表知识入库成功。
4. 耗时处理应交给后台 Worker。
5. 文档版本必须支持安全切换。
6. 任务需要幂等、重试和失败恢复。
7. INDEXED 必须代表真实索引已经可用。

**企业级 RAG 的第一道门槛不是检索效果，而是知识数据能否可靠地进入系统。**

### 13.3 文本切片与 Chunk 设计

#### 13.3.1 为什么需要 Chunk

Embedding 模型通常将一段文本转换成一个向量。

如果直接把整份文档转换成一个向量，会出现几个问题：

1. 检索粒度太粗，无法精准定位具体政策。
2. 一份文档可能包含多个不同主题，语义容易混杂。
3. 检索时会带入大量无关内容。
4. 文本长度可能超过 Embedding 模型的输入限制。

因此，需要先把文档拆成较小的语义片段。

这个片段称为 Chunk。

例如：

```text
售后退款政策
├── Chunk 1：退款适用范围
├── Chunk 2：退款申请条件
├── Chunk 3：退款时间限制
├── Chunk 4：退款例外情况
└── Chunk 5：退款处理流程
```

每个 Chunk 独立生成 Embedding，作为向量检索的基本单位。

#### 13.3.2 固定长度切片与重叠切片

最简单的切片方式是固定长度切片。

例如：

```python
chunk_size = 500
overlap = 100
```

假设原始文本长度为 1200：

```text
Chunk 1: [0, 500)
Chunk 2: [400, 900)
Chunk 3: [800, 1200)
```

相邻 Chunk 重叠 100 个字符。

这种重叠机制叫 Overlap。

主要作用：

**避免重要语义刚好位于 Chunk 边界，导致上下文丢失。**

例如：

```text
Chunk 1:
用户购买商品后，可以在 30 天内申请退货。
特殊商品除外，具体规则见

Chunk 2:
具体规则见特殊商品退货政策。
```

如果没有 Overlap，某些条件可能被切断。

Overlap 可以缓解边界问题，但不能代替合理的语义切分。

注意：chunk_size 和 overlap 必须明确单位。可以使用字符数、Token 数等，不能混为一谈。

#### 13.3.3 按标题、段落和语义切片

企业知识文档通常有明确结构：

```text
退款政策
  一、适用范围
  二、退款条件
  三、特殊情况
  四、处理流程
```

优先按文档结构切分：

1. 先识别标题层级。
2. 再识别段落边界。
3. 尽量保持完整的业务规则。
4. 超过长度限制时，再进一步拆分。
5. 必要时使用 Overlap 保留边界上下文。

推荐采用递归切片策略：

```text
先按标题切分
    ↓
按段落切分
    ↓
按句子切分
    ↓
最后才按字符或 Token 强制切分
```

这种方式比简单固定长度切片更适合企业政策文档。

#### 13.3.4 Chunk 大小与上下文完整性

Chunk 大小不存在适用于所有场景的固定答案。

**Chunk 太大：**

- 检索结果包含过多无关信息。
- 不同主题容易混在一起。
- 传给 LLM 的上下文成本增加。

**Chunk 太小：**

- 业务规则容易被拆散。
- 缺少前置条件和例外说明。
- 单独检索到的内容可能无法理解。

设计时需要平衡：

| 维度               | 影响                   |
| ------------------ | ---------------------- |
| Chunk Size         | 检索粒度与上下文完整性 |
| Overlap            | 边界信息保留           |
| 文档结构           | 语义完整性             |
| Embedding 模型限制 | 输入长度上限           |
| LLM 上下文窗口     | 最终可注入上下文量     |

实际项目中应该通过评估集调整参数，而不是盲目追求某个固定长度。

#### 13.3.5 Chunk 与原始文档的关联

Chunk 不能只是孤立的文本字符串。

每个 Chunk 必须保留来源信息。

建议结构：

```python
class DocumentChunk:
    id: str
    tenant_id: str
    document_id: str
    document_version_id: str

    content: str

    chunk_index: int
    start_offset: int
    end_offset: int

    metadata: dict
```

字段说明：

- document_id：所属逻辑文档。
- document_version_id：所属文档版本。
- chunk_index：在当前版本中的顺序。
- start_offset：原文起始位置。
- end_offset：原文结束位置。
- metadata：标题、页码、章节等附加信息。

为什么需要这些字段？

假设 Retriever 返回：

```text
Chunk:
用户可以在签收后 30 天内申请退款。
```

系统需要能够知道：

- 来自哪份政策文档？
- 属于哪个版本？
- 位于 PDF 第几页？
- 属于哪个章节？
- 是否仍然是有效版本？

这样才能支持引用展示、问题排查和版本管理。

#### 本节核心总结

1. Chunk 是 RAG 的基本检索单位。
2. 固定长度切片简单，但容易破坏语义。
3. Overlap 用于减少边界上下文丢失。
4. 优先按照标题、段落和语义切分。
5. Chunk 大小需要通过评估集调整。
6. Chunk 必须保留 document_id、version_id 和位置信息。
7. 文档版本切换时，必须确保旧 Chunk 不再参与正常检索。

**核心原则：Chunk 不只是文本片段，而是一个具有语义、来源、版本和权限归属的知识单元。**

### 13.4 Chunk 元数据与知识模型设计

#### 13.4.1 Chunk 元数据设计

Metadata 是描述 Chunk 的附加信息。

Chunk 不应该只有：

```python
{
    "content": "用户可以在签收后 30 天内申请退款"
}
```

还应该包含：

```python
{
    "tenant_id": "tenant_001",
    "document_id": "doc_001",
    "document_version_id": "version_002",
    "chunk_index": 3,
    "page_number": 5,
    "section_title": "退款申请条件",
    "source_type": "pdf"
}
```

这些元数据主要解决四个问题：

1. 权限过滤：判断当前用户是否有权访问。
2. 来源追踪：知道知识来自哪份文档。
3. 版本管理：区分新旧知识。
4. 前端展示：展示文档名称、页码和章节。

注意：租户 ID、文档 ID 等关键关联字段建议作为数据库正式列，而不是全部塞进 JSON metadata。

#### 13.4.2 文档、Chunk 与租户的数据关系

建议采用三个核心模型：

**Tenant → Document → DocumentVersion → DocumentChunk**

关系：

```text
Tenant
  │
  └── Document
        │
        ├── DocumentVersion v1
        │      ├── Chunk 1
        │      ├── Chunk 2
        │      └── Chunk 3
        │
        └── DocumentVersion v2
               ├── Chunk 1
               ├── Chunk 2
               └── Chunk 3
```

职责划分：

| 模型            | 职责                       |
| --------------- | -------------------------- |
| Document        | 逻辑文档及其归属           |
| DocumentVersion | 一次具体的文档内容版本     |
| DocumentChunk   | 某个版本拆分出来的知识片段 |

为什么不把所有字段放在一张表？

因为文档、版本和 Chunk 的生命周期不同：

- 一个文档可以有多个版本。
- 一个版本可以有多个 Chunk。
- Chunk 只能属于一个具体版本。
- 文档版本可以独立索引、发布和停用。

这种设计能够避免文档更新时覆盖历史知识。

#### 13.4.3 知识分类与业务标签

企业知识库不能只有文本，还需要业务分类。

例如：

| 分类     | 示例               |
| -------- | ------------------ |
| 退款政策 | 退款期限、退款条件 |
| 换货政策 | 换货范围、换货流程 |
| 物流政策 | 配送时效、签收规则 |
| 产品说明 | 产品规格、使用方法 |
| 售后服务 | 保修期限、维修规范 |

建议支持：

- category：知识分类。
- tags：业务标签。
- source_type：来源类型。
- language：语言。
- department：所属部门。

这些字段可以用于后续检索过滤。

但要注意：

**分类标签不能代替访问权限。**

用户即使知道某个文档的 ID，也不能因此获得访问权限。

#### 13.4.4 文档版本与 Chunk 版本

文档更新必须考虑索引版本的一致性。

例如：

```text
退款政策 v1
    ↓
生成 Chunk v1
    ↓
生成 Embedding v1
    ↓
发布 v1

退款政策更新
    ↓
创建 v2
    ↓
解析、切片、Embedding
    ↓
索引成功
    ↓
切换当前版本为 v2
```

推荐采用发布切换机制：

1. 创建新 DocumentVersion。
2. 独立生成新版本 Chunk。
3. 完成 Embedding 和向量写入。
4. 验证新版本索引完整。
5. 在数据库事务中切换 current_version_id。
6. 后续检索只允许使用当前有效版本。

这样可以避免新版本尚未准备好时，旧版本已经失效。

旧版本可以保留用于审计、回滚和历史追踪。

#### 13.4.5 数据库模型与 Alembic 迁移

建议核心表结构：

**documents**

```text
id
tenant_id
name
description
category
current_version_id
created_at
updated_at
```

**document_versions**

```text
id
document_id
tenant_id
version_number
file_key
file_hash
mime_type
status
error_message
created_at
indexed_at
```

**document_chunks**

```text
id
tenant_id
document_id
document_version_id
chunk_index
content
embedding
start_offset
end_offset
page_number
metadata
created_at
```

关键约束：

1. Document 的 tenant_id 必须明确。
2. DocumentVersion 必须关联所属 Document 和 Tenant。
3. Chunk 必须关联所属 DocumentVersion。
4. 同一版本内 chunk_index 唯一。
5. 同一文档的 version_number 唯一。
6. 通过外键和服务层校验防止跨租户关联。

建议索引：

```sql
CREATE INDEX idx_documents_tenant
ON documents (tenant_id);

CREATE INDEX idx_document_versions_document
ON document_versions (document_id);

CREATE UNIQUE INDEX uq_document_version_number
ON document_versions (document_id, version_number);

CREATE UNIQUE INDEX uq_chunk_version_index
ON document_chunks (document_version_id, chunk_index);

CREATE INDEX idx_chunks_tenant_document
ON document_chunks (tenant_id, document_id);
```

注意：向量字段的具体类型和索引将在 13.5、13.6 实现。当前先明确业务数据关系。

另外，current_version_id 的切换不能只依赖 ORM 关系。需要在事务中校验目标版本确实属于当前文档和租户，避免错误关联。

#### 本节核心总结

1. Document 表示逻辑文档。
2. DocumentVersion 表示文档的具体版本。
3. DocumentChunk 表示某个版本中的知识片段。
4. 关键权限和关联字段应使用正式数据库列。
5. Metadata 用于描述知识分类、位置和来源。
6. 新版本完成索引后再切换当前版本。
7. 数据库约束和服务层校验共同保证数据完整性。

**核心原则：RAG 的知识数据必须具有明确的租户归属、版本归属和来源归属。**

### 13.5 Embedding 与向量检索

#### 13.5.1 Embedding 的原理与作用

Embedding（向量嵌入）是将文本转换成数值向量的技术。

例如：

```text
"用户购买商品后可以申请退款"
             ↓
       Embedding Model
             ↓
[0.12, -0.35, 0.81, 0.24, ...]
```

转换后的向量可以用于计算文本之间的语义相似度。

例如：

- 「如何申请退款？」
- 「退款流程是什么？」
- 「怎样把商品退回去？」

虽然这些句子的字面表达不同，但语义接近，Embedding 模型通常会生成相对接近的向量。

因此，RAG 可以通过向量检索找到语义相关的知识，而不只是匹配关键词。

注意：

Embedding 不是文本压缩，也不是 LLM 生成答案。它主要负责把文本映射到向量空间。

#### 13.5.2 Embedding 模型选择

选择模型时主要关注：

| 维度         | 说明                       |
| ------------ | -------------------------- |
| 语义效果     | 是否理解业务领域和用户表达 |
| 向量维度     | 每个文本生成多少维向量     |
| 最大输入长度 | 单次可以处理多少 Token     |
| 多语言能力   | 是否支持中文等业务语言     |
| 推理成本     | API 价格或本地计算资源     |
| 延迟         | 生成向量需要多长时间       |
| 部署方式     | 云端 API 或本地模型        |

对于中文售后知识库，需要特别关注中文语义检索效果。

不要只根据模型参数量或维度判断模型好坏，应该使用实际售后问答数据进行评估。

#### 13.5.3 向量维度与模型兼容性

假设模型 A 输出 1536 维向量：

```python
vector_a = [0.1, 0.2, ...]  # 1536 dimensions
```

模型 B 输出 768 维向量：

```python
vector_b = [0.3, 0.4, ...]  # 768 dimensions
```

两者维度不同，不能直接进行相同维度的向量距离计算。

但需要注意：

**即使两个模型输出维度相同，也不代表它们的向量空间兼容。**

例如模型 A 和模型 B 都输出 1536 维：

```text
Model A → 1536 dimensions
Model B → 1536 dimensions
```

它们的向量坐标含义可能完全不同。

不能因为维度相同就混合检索。

因此，向量数据需要记录模型标识和模型版本。

建议维护：

```python
{
    "embedding_provider": "provider_a",
    "embedding_model": "model_v1",
    "embedding_dimension": 1536
}
```

模型升级时，通常需要：

1. 创建新的索引版本。
2. 使用新模型重新生成所有 Chunk 向量。
3. 完成新索引验证。
4. 切换检索使用的索引版本。
5. 清理不再需要的旧向量。

不要直接将新旧模型生成的向量混在同一个检索空间中。

#### 13.5.4 向量生成与批量处理

文档索引阶段，需要为每个 Chunk 生成 Embedding。

基本流程：

```text
DocumentChunk
      ↓
Embedding Service
      ↓
Embedding API
      ↓
Vector
      ↓
写入数据库
```

不要在业务 Service 中直接散落模型 API 调用。

建议封装统一接口：

```python
class EmbeddingService:

    async def embed_query(
        self,
        text: str,
    ) -> list[float]:
        ...

    async def embed_documents(
        self,
        texts: list[str],
    ) -> list[list[float]]:
        ...
```

区分两个入口：

- embed_query：生成用户查询向量。
- embed_documents：生成知识文档向量。

部分 Embedding 模型对 Query 和 Document 使用不同的指令或编码方式，不能简单假设两者完全相同。

批量处理时需要考虑：

1. 单批次数量限制。
2. Token 长度限制。
3. API 超时。
4. 请求限流。
5. 失败重试。
6. 返回向量数量与输入数量一致。
7. 向量维度校验。

例如：

```python
vectors = await embedding_service.embed_documents(
    texts=chunk_contents
)

if len(vectors) != len(chunk_contents):
    raise EmbeddingError("Embedding result count mismatch")
```

写入数据库之前，还应验证向量维度、数值有效性，避免 NaN 或无穷值进入索引。

#### 13.5.5 相似度计算与距离度量

向量检索的核心是比较两个向量之间的距离或相似度。

常见方式：

**1. Cosine Similarity（余弦相似度）**

衡量两个向量方向的接近程度。
$$
\operatorname{cos}(A,B)=
\frac{A\cdot B}{|A||B|}
$$
通常值越大，表示方向越接近。

**2. Euclidean Distance（欧氏距离）**

衡量两个向量之间的直线距离。
$$
d(A,B)=\sqrt{\sum_i(A_i-B_i)^2}
$$
通常值越小，表示距离越近。

**3. Inner Product（内积）**

计算两个向量对应维度乘积的总和。
$$
A\cdot B=\sum_i A_iB_i
$$
具体选择取决于 Embedding 模型的训练方式和是否归一化。

不能简单认为某一种距离度量永远最好。

#### 本节核心总结

1. Embedding 将文本转换成向量。
2. 向量检索可以实现语义相似度匹配。
3. 向量维度相同不代表向量空间兼容。
4. Query 和 Document 的 Embedding 方式需要遵循模型要求。
5. Embedding 应统一封装，避免业务代码直接依赖供应商 SDK。
6. 批量生成需要处理限流、重试、数量和维度校验。
7. 更换模型通常需要重新构建知识向量索引。
8. 相似度算法需要与模型特性匹配。

**核心原则：向量不只是一个浮点数组，它必须明确属于哪个模型、哪个版本和哪个索引空间。**

### 13.6 pgvector 向量数据库实战

#### 13.6.1 pgvector 的基本能力

pgvector 是 PostgreSQL 的向量扩展，可以让 PostgreSQL 同时管理：

- 业务关系数据
- 文档元数据
- Chunk 文本
- Embedding 向量

不需要额外部署独立向量数据库。

启用扩展：

```sql
CREATE EXTENSION IF NOT EXISTS vector;
```

常用向量类型：

```sql
embedding vector(1536)
```

这里的 1536 表示向量维度，必须与 Embedding 模型输出维度一致。

pgvector 常见能力：

| 能力       | 作用             |
| ---------- | ---------------- |
| vector     | 存储向量         |
| 向量运算符 | 计算距离         |
| HNSW       | 近似最近邻索引   |
| IVFFlat    | 近似最近邻索引   |
| SQL WHERE  | 结合业务条件过滤 |

#### 13.6.2 向量字段与索引设计

假设使用 1536 维 Embedding。

SQLAlchemy 模型示意：

```python
from pgvector.sqlalchemy import Vector
from sqlalchemy.orm import Mapped, mapped_column

class DocumentChunk(Base):
    __tablename__ = "document_chunks"

    id: Mapped[str] = mapped_column(primary_key=True)

    tenant_id: Mapped[str] = mapped_column(
        nullable=False,
        index=True,
    )

    content: Mapped[str] = mapped_column(
        nullable=False,
    )

    embedding: Mapped[list[float]] = mapped_column(
        Vector(1536),
        nullable=False,
    )
```

注意：

- Vector(1536) 必须与模型维度一致。
- tenant_id 需要普通数据库索引。
- 向量索引和普通 B-tree 索引解决的是不同问题。
- 不要只建立向量索引而忽略业务过滤索引。

常见向量索引：

**HNSW**

特点：

- 查询速度通常较快。
- 召回效果通常较好。
- 建索引需要更多内存。
- 构建时间和索引体积可能较大。

**IVFFlat**

特点：

- 通过聚类分区缩小搜索范围。
- 需要根据数据规模调整 lists 和 probes。
- 通常需要先有一定规模的数据再建立索引。

初期项目可以先使用精确检索建立正确性基线，再根据数据规模和查询性能决定是否引入近似索引。

#### 13.6.3 向量数据写入与更新

Embedding 生成后，将向量写入 Chunk 对应记录。

```python
chunk.embedding = embedding

await session.commit()
```

批量写入时建议：

1. 先生成 Embedding。
2. 校验向量数量。
3. 校验每个向量的维度。
4. 检查 NaN、Infinity 等非法值。
5. 批量写入数据库。
6. 在事务中提交。

特别注意：

文档版本索引不能只考虑写入成功，还要考虑整批数据是否完整。

例如某个版本需要生成 100 个 Chunk：

```text
预期 Chunk：100
实际写入：100
Embedding 成功：100
```

只有全部完成并通过校验，才能将该版本标记为 INDEXED。

如果部分写入失败，应支持安全重试和清理不完整数据，不能让不完整版本成为当前有效版本。

#### 13.6.4 Top-K 相似度检索

假设用户问题已经转换为查询向量。

pgvector 提供常见距离运算符：

| 运算符 | 含义            |
| ------ | --------------- |
| <->    | L2 欧氏距离     |
| <#>    | 负内积          |
| <=>    | Cosine Distance |

Cosine Distance 查询：

```sql
SELECT
    id,
    content,
    embedding <=> :query_vector AS distance
FROM document_chunks
ORDER BY embedding <=> :query_vector
LIMIT 5;
```

这里有一个重要细节：

**Cosine Distance 越小，表示越相似。**

不要把距离值误认为相似度分数。

如果需要余弦相似度，可以转换：

```text
similarity = 1 - distance
```

但具体评分仍然需要结合模型和实际数据评估。

#### 13.6.5 过滤条件与向量检索结合

企业 RAG 最重要的地方之一：不能只根据向量相似度查询。

例如：

```sql
SELECT
    id,
    content,
    embedding <=> :query_vector AS distance
FROM document_chunks
WHERE tenant_id = :tenant_id
  AND document_version_id IN (
      SELECT current_version_id
      FROM documents
      WHERE tenant_id = :tenant_id
  )
ORDER BY embedding <=> :query_vector
LIMIT 5;
```

上面只是概念示意，真实实现还需要验证版本状态、文档授权和关联完整性。

推荐的检索约束：

- tenant_id 必须来自服务端可信上下文。
- 文档必须属于当前租户。
- 文档必须处于可检索状态。
- 版本必须是当前发布版本。
- 用户必须拥有对应文档访问权限。

注意一个性能陷阱：

**向量索引和 WHERE 过滤条件组合时，不一定能得到预期的 Top-K 结果。**

例如近似索引先找到一批候选，再过滤掉大量其他租户的数据，最终可能不足 K 条。

因此需要实际测试过滤后的召回率和结果数量，不能只看 SQL 是否包含 WHERE。

#### 13.6.6 索引性能与查询优化

向量检索需要关注三个维度：

**一、查询延迟**

一次检索耗时多少毫秒？

**二、Recall@K**

真实相关知识中，有多少被 Top-K 检索召回？

**三、过滤后的召回质量**

应用 tenant_id、文档权限和版本条件后，是否仍能找到真正相关的知识？

常见优化方式：

1. 建立租户和文档过滤索引。
2. 根据数据规模选择 HNSW 或 IVFFlat。
3. 合理设置 ef_search 或 probes。
4. 避免返回过多无用 Chunk。
5. 使用 EXPLAIN ANALYZE 检查查询计划。
6. 通过真实问答集评估召回效果。

还需要注意 pgvector 的一个版本特性：

近似索引在过滤条件下可能出现候选数量不足。较新的 pgvector 版本支持 iterative index scans，可以在部分场景下继续扫描以补足结果，但仍需根据实际版本和查询计划验证。

#### 本节核心总结

1. pgvector 让 PostgreSQL 支持向量存储和检索。
2. 向量维度必须与 Embedding 模型匹配。
3. HNSW 和 IVFFlat 都是近似最近邻索引。
4. <->、<#>、<=> 分别对应不同距离计算方式。
5. Cosine Distance 越小，越相似。
6. Top-K 必须结合租户、版本和文档权限过滤。
7. 向量索引不代表所有过滤查询都能高效执行。
8. 必须通过真实数据和查询计划验证性能。

**核心原则：向量检索只是 RAG 的搜索引擎，企业级 RAG 的正确性还取决于业务过滤和权限约束。**

### 13.7 检索结果与引用溯源

#### 13.7.1 检索结果的数据结构

Retriever 不应该只返回一段拼接后的文本，而应该返回结构化结果。

每个检索结果至少包含：

- `chunk_id`：Chunk 唯一标识
- `content`：Chunk 文本内容
- `score`：相似度或距离分数
- `document_id`：所属文档
- `document_version_id`：所属文档版本
- `chunk_index`：Chunk 在文档中的位置
- `metadata`：页码、标题、章节等来源信息

**核心：检索结果既要提供知识内容，也必须保留来源信息。**

#### 13.7.2 相似度阈值与无结果处理

Top-K 只代表返回最相似的 K 条，不代表这些结果一定相关。

因此需要设置相似度阈值：

- 达到阈值：允许作为回答依据。
- 未达到阈值：不能当作可靠证据。
- 没有结果：明确告知缺少知识依据。

注意：

- 不要为了得到结果而无限降低阈值。
- 不要让 LLM 在没有证据时编造售后政策。
- 可以请求用户补充信息，或转人工处理。

**核心：没有可靠证据时，允许 Agent 不回答。**

#### 13.7.3 检索结果去重与排序

检索可能出现：

- 同一个 Chunk 重复命中。
- 同一文档的多个相邻 Chunk 命中。
- 多个文档包含重复内容。

常见处理方式：

1. 按 Chunk ID 去重。
2. 按相关性分数排序。
3. 根据 Document、Version 和 Chunk 位置识别相邻内容。
4. 必要时合并相邻 Chunk，恢复完整语义。
5. 控制最终上下文长度。

注意：不能简单地把相邻 Chunk 全部删除，否则可能丢失回答所需的上下文。

#### 13.7.4 Chunk 到原始文档的溯源

知识引用必须保留完整的数据关联：

```
Chunk → DocumentVersion → Document
```

其中：

- Document：逻辑文档，例如《售后退款政策》。
- DocumentVersion：文档的具体版本。
- Chunk：具体知识片段。

Chunk 应保存必要的位置元数据：

- `chunk_index`
- `page_number`
- `section_title`
- `start_offset`
- `end_offset`

这样用户才能从检索结果定位到原始文档及其具体位置。

#### 13.7.5 回答中的引用生成

不要让 LLM 自由生成引用 ID。

正确流程：

1. Retriever 返回真实 Chunk。
2. 系统为本次检索结果分配可引用的证据 ID。
3. 将证据 ID 和对应文本一起交给 LLM。
4. LLM 根据证据生成回答，并指出使用了哪些证据。
5. 后端校验引用 ID 必须属于本次实际检索结果。
6. 后端根据真实 Chunk 数据组装最终引用结构。

例如：

```json
{
  "answer": "符合条件的订单可以申请退款。",
  "citations": [
    {
      "citation_id": "cite_001",
      "chunk_id": "chunk_123",
      "document_id": "doc_001",
      "document_version_id": "version_002",
      "page_number": 3,
      "quote": "符合退款条件的订单可以提交退款申请。"
    }
  ]
}
```

以上仅为结构示意，实际字段应根据项目的数据模型设计。

**核心：LLM 可以选择引用哪些证据，但不能凭空创造证据。**

#### 13.7.6 前端展示知识来源

前端不应该只展示一个引用编号，而应该让用户能够核验依据。

建议展示：

- 文档名称
- 文档版本
- 页码或章节
- 原文片段
- 引用标识
- 可选的原始文档跳转入口

用户点击引用后，可以查看对应知识片段及其原始文档位置。

前端展示的数据必须来自后端真实引用结构，不能根据回答文本自行猜测来源。

#### 13.7.7 本节核心总结

RAG 检索结果不仅要回答“找到了什么”，还必须回答：

1. 找到的内容是什么？
2. 为什么认为它相关？
3. 它来自哪份文档？
4. 它属于哪个版本？
5. 它在原文的什么位置？
6. 最终回答究竟引用了哪些证据？

**最终原则：检索、回答、引用三者必须保持可验证的数据关联。**

### 13.8 多租户与文档权限隔离

#### 13.8.1 RAG 中的多租户安全风险

企业 RAG 存储了大量私有知识，例如：

- 售后退款政策
- 客户合同
- 内部操作手册
- 企业专属服务规范

多租户系统必须保证：

- 租户 A 不能检索租户 B 的知识。
- 用户不能访问自己无权查看的文档。
- Agent 不能通过 Tool 间接获取越权数据。
- 引用和原文预览不能泄漏其他租户的信息。

**核心：向量检索也属于数据访问，必须遵循业务系统的权限边界。**

#### 13.8.2 租户级检索过滤

每次检索都必须包含租户条件。

`tenant_id` 必须来自后端可信的认证上下文，而不是直接信任前端传参或 LLM 推断。

概念 SQL：

```sql
SELECT *
FROM document_chunks
WHERE tenant_id = :authenticated_tenant_id
ORDER BY embedding <=> :query_vector
LIMIT 5;
```

注意：

- tenant_id 必须参与数据库查询。
- 不能依赖前端隐藏数据。
- 不能因为用户知道某个 Chunk ID 就允许访问。
- 后台任务也必须明确使用正确的租户上下文。

#### 13.8.3 文档级访问权限控制

租户隔离不代表租户内所有用户都能访问全部文档。

例如：

- 普通客服只能访问公开售后政策。
- 管理员可以访问内部管理手册。
- 特定部门才能访问专属业务文档。

因此检索条件还需要包含文档访问范围。

概念上：

```sql
WHERE tenant_id = :tenant_id
  AND document_id IN (:authorized_document_ids)
```

实际项目中应根据已有 RBAC、文档授权模型设计，避免重复实现一套权限系统。

#### 13.8.4 权限过滤与向量检索的执行顺序

推荐逻辑：

1. 验证用户身份。
2. 从认证上下文确定 tenant_id。
3. 获取用户允许访问的文档范围。
4. 在数据库检索中应用租户和文档权限条件。
5. 在合法数据范围内执行向量相似度排序。
6. 返回授权范围内的 Chunk。

**不要先检索全库，再把无权限结果交给 LLM 过滤。**

原因：

- 越权内容可能进入 Prompt。
- 可能通过日志、事件或引用泄漏。
- 后置过滤可能导致候选结果不足。
- 可能产生信息侧信道。

#### 13.8.5 防止跨租户数据泄漏

不能只保护向量检索 SQL。

还要检查整个数据访问链路：

- 文档详情接口
- Chunk 详情接口
- 原始文件下载
- 引用详情接口
- 文档预览
- Agent Knowledge Tool
- 后台索引任务
- 日志与事件记录

尤其注意：用户即使无法通过搜索找到其他租户的文档，也可能通过猜测 document_id 或 chunk_id 直接访问详情接口。

因此每个数据访问入口都必须重新执行权限校验。

#### 13.8.6 多租户检索安全测试

建议至少覆盖以下测试：

| 测试场景                   | 预期结果       |
| -------------------------- | -------------- |
| 租户 A 检索自己的文档      | 可以检索       |
| 租户 A 检索租户 B 的文档   | 不返回         |
| A 用户访问无权限文档       | 拒绝访问       |
| 修改请求中的 tenant_id     | 不能扩大权限   |
| 猜测其他租户的 Chunk ID    | 无法读取       |
| 访问其他租户的原始文件     | 拒绝访问       |
| 通过 Agent Tool 越权检索   | 不返回越权内容 |
| 通过引用接口访问越权 Chunk | 拒绝访问       |

建议使用两个真实租户和具有不同文档权限的用户进行集成测试。

不能只 Mock 权限判断，必须验证真实数据库查询结果。

#### 13.8.7 本节核心总结

企业级 RAG 的权限边界有两层：

1. **租户级隔离**：不能访问其他租户的数据。
2. **文档级授权**：不能访问当前租户内无权查看的文档。

必须保证权限过滤覆盖：

- 检索
- 文档读取
- Chunk 读取
- 原始文件访问
- 引用溯源
- Agent Tool

**最终原则：先确定用户有权访问哪些知识，再在授权范围内进行检索。**

### 13.9 RAG 接入售后 Agent

#### 13.9.1 封装知识检索 Service

不要把向量检索 SQL、Embedding 调用和权限判断直接写进 Agent。

建议分层：

- Embedding Service：负责文本向量化。
- Retrieval Service：负责检索、过滤、排序和结果组装。
- Knowledge Tool：负责 Agent 与检索服务之间的接口。
- Agent：负责理解问题、调用工具和组织最终回答。

核心原则：检索逻辑独立于 Agent，方便测试、复用和优化。

#### 13.9.2 设计售后知识查询 Tool

Knowledge Tool 是 Agent 使用企业知识的入口。

例如：

```
search_after_sales_knowledge
```

输入可以包括：

- `query`：用户的问题。
- `category`：知识分类，可选。
- `top_k`：返回数量，可选。

输出应为结构化结果：

- `results`：检索到的知识片段。
- `score`：相关性分数。
- `citations`：对应的来源信息。
- `has_reliable_evidence`：是否存在可靠证据。

Tool 不应该负责最终回答，而是返回可信证据给 Agent。

#### 13.9.3 Tool 参数与权限校验

Tool 必须执行参数校验和权限校验。

重点：

- query 不能为空。
- top_k 必须限制最大值。
- category 必须属于允许范围。
- tenant_id 从可信认证上下文获取。
- 文档权限由后端权限系统确定。
- 不能信任 LLM 自行提供的权限参数。

**核心：LLM 可以决定查什么，但不能决定自己有权访问什么。**

#### 13.9.4 检索结果注入 Agent 上下文

检索成功后，将结构化证据注入 Agent 上下文。

建议保留：

- evidence_id
- chunk_id
- content
- score
- document_id
- document_version_id
- page_number
- section_title

Prompt 应明确要求：

1. 优先依据检索证据回答。
2. 不得把证据没有说明的内容伪装成政策事实。
3. 没有可靠证据时明确说明。
4. 引用只能使用本次检索返回的 evidence_id。

不要将整个知识库塞进 Prompt，只注入当前问题相关的有限证据。

#### 13.9.5 Agent 基于知识回答售后政策问题

Agent 可以将结构化业务 Tool 与知识 Tool 组合使用。

例如：

用户问：这个订单是否符合退款政策？

Agent 可以：

1. 调用订单 Tool 获取订单状态。
2. 调用 Knowledge Tool 检索退款政策。
3. 综合订单事实和政策证据。
4. 给出判断及引用。

注意两种数据来源的职责：

- 订单 Tool：提供真实业务状态。
- Knowledge Tool：提供政策和操作规范。

RAG 不应该替代结构化业务查询。

#### 13.9.6 引用信息传递到前端

后端应维护结构化引用对象。

建议回答结构：

```json
{
  "answer": "根据当前退款政策，该订单需要满足相应退款条件。",
  "citations": [
    {
      "citation_id": "cite_001",
      "document_id": "doc_001",
      "document_version_id": "version_002",
      "chunk_id": "chunk_123",
      "page_number": 3,
      "quote": "符合退款条件的订单可以提交退款申请。"
    }
  ]
}
```

以上是概念示意，实际字段以项目 API 契约为准。

前端负责：

- 展示回答。
- 展示引用来源。
- 显示文档名称、页码和原文片段。
- 提供合法的来源查看入口。

前端不能自行推断引用，也不能相信模型生成的任意 URL。

#### 13.9.7 RAG 与现有 Run Event、Timeline 联动

RAG 接入后，知识检索也是 Agent 执行过程中的一个 Tool 调用。

应复用现有 Run 生命周期和事件基础设施。

可以记录：

- Knowledge Tool 开始执行。
- 检索成功或失败。
- 检索耗时。
- 命中数量。
- 是否找到可靠证据。
- 必要的来源摘要。

注意：

- 不要把完整 Chunk 原文无差别写入事件。
- 不要将敏感文档内容暴露在普通 Timeline。
- 事件应保留必要的关联标识，支持审计和排查。
- 检索失败不能伪装成成功。
- Tool 结果与最终回答的引用必须保持一致。

#### 13.9.8 本节核心总结

完整链路：

```
用户问题 → Agent → Knowledge Tool → Retrieval Service → Embedding → pgvector → 权限过滤 → 结构化证据 → Agent 回答 → citations → 前端 Timeline
```

本节需要掌握四个边界：

1. **检索边界**：Retrieval Service 负责知识检索。
2. **权限边界**：后端负责租户与文档授权。
3. **证据边界**：LLM 只能引用真实检索结果。
4. **执行边界**：复用现有 Run Event 和 Timeline。

**最终原则：让 Agent 获得知识能力，但不要破坏现有 Agent 的工具、权限和执行架构。**

### 13.10 RAG 评估与检索优化

#### 13.10.1 建立售后知识问答评估集

不能凭主观感觉判断 RAG 是否有效。

需要建立固定评估集，每条数据至少包含：

- `query`：用户问题。
- `expected_document_ids`：预期相关文档。
- `expected_chunk_ids`：预期相关知识片段。
- `reference_answer`：参考答案。
- `tenant_id`：测试租户。
- `expected_citations`：预期引用来源。

售后场景可以覆盖：

- 退款条件。
- 退货时效。
- 物流赔偿。
- 商品保修。
- 特殊订单处理。
- 不存在政策依据的问题。

评估集必须固定，方便比较不同检索策略。

#### 13.10.2 检索命中率与召回率

常见指标：

**Precision@K（准确率）**

Top-K 结果中，相关结果占多少。


$$
Precision@K =
\frac{TopK中的相关结果数}{K}
$$


**Recall@K（召回率）**

所有相关结果中，有多少被 Top-K 找到。


$$
Recall@K =
\frac{TopK中的相关结果数}{全部相关结果数}
$$


**MRR（Mean Reciprocal Rank）**

衡量第一个相关结果出现的位置。

第一个相关结果越靠前，MRR 越高。

**NDCG@K**

考虑结果相关性等级和排序位置，衡量整体排序质量。

注意：召回、排序和最终回答质量是不同层次，不能只用一个指标代替全部评估。

#### 13.10.3 BM25 关键词检索

BM25 是经典的关键词相关性检索算法。

它主要考虑：

- 查询词是否出现在文档中。
- 词频。
- 逆文档频率（IDF）。
- 文档长度归一化。

优势：

- 精确关键词匹配。
- 商品型号、订单术语、政策编号等检索。
- 不依赖 Embedding 模型。

局限：

- 不擅长理解语义相近但表达不同的问题。
- 同义词和自然语言改写可能影响召回。

例如：

用户问「退货需要几天内申请？」

BM25 可以匹配包含「退货」「申请期限」等关键词的政策内容。

#### 13.10.4 向量检索与混合检索

向量检索通过 Embedding 计算语义相似度。

例如：

- 用户说「东西坏了能不能退钱？」
- 文档写「商品质量问题可申请退款」。

即使关键词不同，也可能检索到相关内容。

混合检索将两种方式结合：

- BM25：擅长关键词匹配。
- Vector Search：擅长语义匹配。

典型流程：

1. 执行 BM25 检索。
2. 执行向量检索。
3. 合并两组候选结果。
4. 使用融合算法统一排序。
5. 返回候选 Chunk。

#### 13.10.5 RRF 融合排序

RRF（Reciprocal Rank Fusion）通过排名融合不同检索结果。

公式：
$$
RRF(d)=\sum_{r\in R}\frac{1}{k+rank_r(d)}
$$
其中：

- (d)：候选文档。
- (R)：不同检索结果列表。
- (rank_r(d))：文档在某个检索列表中的排名。
- (k)：平滑常数。

RRF 的优势：

- 不需要不同检索方式的原始分数具有相同量纲。
- 可以融合 BM25 和向量检索。
- 通过排名综合判断候选结果。

**注意：RRF 融合的是排名，不是简单相加原始相似度分数。**

#### 13.10.6 Reranker 重排序

Retriever 和 Reranker 的职责不同。

**Retriever：初步召回**

- 快速搜索大量知识片段。
- 取得 Top-K 候选。
- 重点是召回相关内容。

**Reranker：精细排序**

- 对 Query 和候选 Chunk 进行更深入的相关性判断。
- 重新计算候选相关性。
- 输出更准确的排序结果。

典型流程：

```
Query → BM25 + Vector Search → RRF → Top-N → Reranker → Top-K
```

Reranker 通常计算成本更高，因此先召回，再重排序。
top-N 是初始召回候选数量，Reranker 仅对 Top-N 候选进行排序。
top-K 是最终返回的排序结果数量。

#### 13.10.7 Query 改写与查询优化

用户问题不一定适合直接检索。

Query 改写可以：

- 补充对话上下文。
- 消除指代不清。
- 提取关键业务术语。
- 将复杂问题拆分为多个子问题。
- 生成适合关键词和向量检索的查询表达。

例如：

原问题：「那超过这个时间呢？」

结合上下文改写：

「商品签收超过 7 天后是否还能申请退货退款？」

注意：

- 改写不能改变用户真实意图。
- 不能凭空添加政策条件。
- 不能绕过权限过滤。
- 改写后的 Query 仍需经过正常检索和评估。

#### 13.10.8 检索效果对比与基线记录

优化不能只展示几个成功案例。

建议逐步对比：

| 方案         | 检索方式                  |
| ------------ | ------------------------- |
| Baseline     | 纯向量检索                |
| Experiment A | BM25                      |
| Experiment B | 向量 + BM25               |
| Experiment C | 混合检索 + RRF            |
| Experiment D | 混合检索 + RRF + Reranker |
| Experiment E | 加入 Query 改写           |

每次实验记录：

- Precision@K (准确性)
- Recall@K (召回率)
- MRR / NDCG (排序质量)
- 查询延迟 (毫秒)
- Embedding 调用成本 (次)
- Reranker 调用成本 (次)
- 最终回答引用正确率 (%)

必须在相同评估集、相同权限条件下比较。

优化目标不是单纯提高召回率，而是在准确性、延迟和成本之间取得合理平衡。

#### 13.10.9 本节核心总结

RAG 检索优化的演进：

```
向量检索 → BM25 → 混合检索 → RRF → Reranker → Query 改写
```

评估体系：

1. 用固定评估集建立基线。
2. 用 Recall@K 衡量召回能力。
3. 用 Precision@K 衡量检索准确性。
4. 用 MRR / NDCG 衡量排序质量。
5. 用引用正确率验证最终证据。
6. 用延迟和成本评估工程可用性。

**最终原则：每一次检索优化都必须有评估数据证明，而不是凭感觉判断。**

### 13.11 全链路测试与项目验收

#### 13.11.1 文档摄取与解析测试

验证真实文档从上传到解析的完整过程。

测试内容：

- PDF、DOCX、Markdown 等格式上传。
- 原始文件正确存储。
- Document 和 DocumentVersion 正确创建。
- 文档解析结果正确。
- 解析失败能够记录错误。
- 失败任务支持重试。
- 重复处理不会产生重复数据。

重点：不能只验证上传接口成功，还要验证后台处理链路。

#### 13.11.2 Chunk 与向量检索测试

验证文本切片和向量索引是否正确。

测试内容：

- Chunk 数量合理。
- Chunk 内容没有明显丢失。
- Chunk 顺序正确。
- 文档版本关联正确。
- Embedding 维度正确。
- 向量成功写入 pgvector。
- Top-K 检索结果符合预期。
- 文档版本切换后旧版本不再参与正常检索。

建议使用真实 PostgreSQL 和 pgvector 进行集成测试。

#### 13.11.3 多租户与文档权限测试

这是企业级 RAG 最重要的安全验收项之一。

至少覆盖：

| 测试场景                  | 预期结果 |
| ------------------------- | -------- |
| 租户 A 检索自己的知识     | 成功     |
| 租户 A 检索租户 B 的知识  | 不返回   |
| 用户访问无权限文档        | 拒绝     |
| 用户猜测其他租户 Chunk ID | 无法读取 |
| 用户访问其他租户原始文件  | 拒绝     |
| Agent Tool 越权检索       | 不返回   |
| 引用接口访问越权 Chunk    | 拒绝     |

测试必须覆盖真实数据库查询，不能只 Mock 权限判断。

#### 13.11.4 Agent 知识问答集成测试

验证真实 Agent 执行链路：

1. 用户提交售后政策问题。
2. Agent 判断需要知识检索。
3. Agent 调用 Knowledge Tool。
4. Tool 调用 Retrieval Service。
5. 检索服务返回授权范围内的知识片段。
6. Agent 根据证据生成回答。
7. 后端返回结构化引用。
8. Run Event 和 Timeline 正确记录执行过程。

重点验证 Tool 参数、权限上下文和证据传递。

#### 13.11.5 引用溯源正确性测试

不能只验证回答中存在引用编号。

需要验证：

- citation_id 对应真实检索证据。
- chunk_id 确实存在。
- document_id 关联正确。
- document_version_id 正确。
- 页码和章节位置正确。
- 引用原文与实际 Chunk 内容一致。
- 引用不能访问无权限文档。
- LLM 伪造的引用 ID 会被拒绝。

**核心：引用必须能够从最终回答追溯到真实知识来源。**

#### 13.11.6 外部服务异常与恢复测试

RAG 依赖外部 Embedding Provider 和后台处理流程。

需要测试：

- Provider 超时。
- Provider 返回错误。
- Embedding 维度不匹配。
- 批量请求部分失败。
- Worker 执行中断。
- 数据库写入失败。
- 任务重试。
- 重复任务幂等。

失败不能被标记为 INDEXED，必须保留可恢复状态。

#### 13.11.7 RAG 效果评估与最终验收

使用固定售后问答评估集进行验收。

至少记录：

- Recall@K
- Precision@K
- MRR / NDCG
- 引用正确率
- 无证据问题的拒答正确率
- 查询延迟
- Embedding 和 Reranker 成本

对比纯向量检索与后续优化方案，记录实际实验结果。

#### 13.11.8 第十三章最终验收标准

完整交付需要满足：

1. 支持售后知识文档上传。
2. 支持文档解析和版本管理。
3. 支持文本切片和 Chunk 元数据。
4. 支持 Embedding 生成。
5. 使用 pgvector 持久化向量。
6. 支持 Top-K 知识检索。
7. 严格执行租户和文档权限隔离。
8. Knowledge Tool 接入现有 Agent。
9. Agent 能够根据知识证据回答售后问题。
10. 回答支持真实引用溯源。
11. 前端能够展示知识来源。
12. Run Event 和 Timeline 能够记录知识检索过程。
13. 具备完整集成测试和安全测试。
14. 建立固定问答评估集和检索基线。

**最终原则：RAG 不只是一个向量搜索功能，而是一套包含知识管理、检索、权限、Agent 集成、引用和评估的完整企业级系统。**



### 工程补充：统一开发环境与进程管理

#### 1. 为什么需要统一启动入口？

随着 Agent 系统逐渐复杂，开发环境不再只有前端和后端。

一个完整的本地开发环境可能包含：

- PostgreSQL：业务数据和向量数据。
- Redis：消息队列或任务调度。
- FastAPI：HTTP API。
- React：前端页面。
- Knowledge Worker：知识文档摄取。
- Agent Run Worker：后台 Agent 执行。

如果每次都手动打开多个终端、逐个执行启动命令，很容易遗漏依赖或启动错误的 Worker。

因此需要统一的开发环境编排入口。

#### 2. 统一启动不等于业务耦合

统一启动工具只负责管理进程生命周期，不应该把所有服务合并成一个进程。

推荐结构：

```
开发启动入口
    │
    ├── PostgreSQL
    ├── Redis
    ├── FastAPI
    ├── React
    ├── Knowledge Worker
    └── Agent Run Worker
```

每个服务仍然独立运行、独立重启、独立记录日志。

#### 3. 进程管理需要关注什么？

重点是四件事：

1. **启动顺序**：先启动基础设施，再启动依赖它们的应用。
2. **健康检查**：不能只判断进程存在，还要判断服务是否真正可用。
3. **进程回收**：停止主启动器时，必须回收它创建的子进程。
4. **故障传播**：关键 Worker 异常退出时，启动器应该能够发现并报告。

#### 4. Docker Compose 与 Make 的职责

- Docker Compose：管理数据库、Redis 等基础设施容器。
- Make：提供统一命令入口。
- 启动脚本：管理本地前后端和 Worker 进程。

三者职责不同，不应该混为一谈。

#### 5. 本项目的最终使用体验

```
make dev
make dev-status
make dev-logs
make dev-down
```

记住：

**统一管理开发环境，不代表把所有服务变成一个服务；而是让多个独立服务拥有统一的生命周期管理入口。**



## 14. LangGraph Checkpoint 与恢复

### 14.1 Checkpoint 基础与恢复语义

#### 14.1.1 Checkpoint 是什么？

Checkpoint 是 LangGraph 在图执行过程中持久化的状态快照。

它保存的是 Graph State，而不只是日志。

核心价值：

- 执行状态持久化。
- 服务重启后恢复执行。
- 支持同一会话的多轮交互。
- 支持历史状态回溯。
- 为人工审批、中断恢复提供基础。

#### 14.1.2 Checkpoint 保存什么？

典型 Checkpoint 包含：

| 内容             | 作用                          |
| ---------------- | ----------------------------- |
| channel_values   | 当前 Graph State 中各字段的值 |
| channel_versions | State Channel 的版本信息      |
| versions_seen    | 节点已观察到的版本            |
| pending_sends    | 待处理的节点发送任务          |
| metadata         | 执行阶段、来源等元信息        |

注意：Checkpoint 保存的是图执行状态，不等于保存整个业务数据库。

订单、退款、审批等业务事实仍应由业务数据库负责持久化。

#### 14.1.3 thread_id 的作用

`thread_id` 是 LangGraph Checkpoint 的核心定位标识。

它用于区分不同的执行线程，使 Checkpointer 能够找到对应线程的历史状态。

示例：

```python
config = {
    "configurable": {
        "thread_id": "conversation-123"
    }
}

result = graph.invoke(
    {"messages": [("user", "查询退款进度")]},
    config=config,
)
```

同一个 `thread_id` 可以持续追加交互并延续历史状态。

不同 `thread_id` 对应不同的执行上下文。

注意区分：

- `thread_id`：LangGraph 执行线程标识。
- `checkpoint_id`：某个具体 Checkpoint 的标识。
- `checkpoint_ns`：Checkpoint 命名空间，用于区分子图等执行范围。
- `run_id`：业务系统中的一次 Agent Run 标识。

不要直接把这些标识混为一谈。

#### 14.1.4 Checkpoint 与恢复

假设一个图执行流程：

```text
START
  ↓
理解用户意图
  ↓
查询订单
  ↓
判断退款条件
  ↓
执行退款
  ↓
END
```

如果执行到查询订单之后，Checkpoint 已成功保存，此时服务崩溃。

恢复时，LangGraph 可以利用已保存的状态继续执行，而不必简单地从头重新开始。

但需要注意：

Checkpoint 只记录已经持久化的图状态。

如果某个节点执行了外部操作，却在 Checkpoint 保存之前发生故障，那么恢复时可能再次执行该节点。

因此，不能把 Checkpoint 当作外部副作用的 exactly-once 保证。

#### 14.1.5 Checkpoint 与业务幂等

例如退款节点：

```python
async def refund_node(state):
    refund_id = state["refund_id"]

    return await refund_service.execute(
        refund_id=refund_id,
        idempotency_key=f"refund:{refund_id}",
    )
```

这里真正防止重复退款的不是 Checkpoint，而是业务层幂等机制。

需要结合：

- 稳定的业务幂等键。
- 数据库唯一约束。
- 退款状态机。
- 外部接口幂等支持。
- 必要时使用 Outbox 等可靠投递机制。

#### 14.1.6 Checkpoint 与 Agent Run 的职责边界

在当前项目中，两者不能互相替代。

| 模块          | 职责                           |
| ------------- | ------------------------------ |
| Agent Run     | 业务级执行实例与生命周期       |
| RunEvent      | 面向前端展示的执行事件         |
| Checkpoint    | LangGraph 内部执行状态持久化   |
| thread_id     | 定位 LangGraph 执行线程        |
| checkpoint_id | 定位某次状态快照               |
| 业务数据库    | 保存订单、退款、审批等业务事实 |

**核心原则：Checkpoint 管执行恢复，业务数据库管业务事实，RunEvent 管执行可观测性。**

#### 14.1.7 本节结论

1. Checkpoint 保存 Graph State，不只是日志。
2. `thread_id` 用于定位执行线程。
3. Checkpoint 支持恢复，但不保证外部副作用只执行一次。
4. 外部副作用必须依赖业务幂等和持久化状态保护。
5. Checkpoint、Agent Run、RunEvent 各自承担不同职责。



### 14.2 Checkpointer 类型、PostgreSQL 持久化与生产环境选型

#### 14.2.1 Checkpointer 的职责

Checkpointer 是 LangGraph 提供的状态持久化机制。

它负责：

- 保存 Graph State。
- 根据 `thread_id` 管理执行线程。
- 保存不同执行节点之间的状态快照。
- 支持中断后恢复、人工介入后继续执行。
- 支持查看历史 Checkpoint 和回溯状态。

它不负责：

- 管理业务 Run 生命周期。
- 保证外部 API 调用 exactly-once。
- 自动保证业务表与 Checkpoint 原子一致。
- 替代业务数据库中的订单、退款、审批等事实记录。

#### 14.2.2 MemorySaver：内存 Checkpointer

MemorySaver 将 Checkpoint 保存在进程内存中。

优点：

- 不需要额外数据库。
- 启动简单。
- 适合本地开发、单元测试和快速验证 Graph 逻辑。

缺点：

- 进程重启后数据丢失。
- 无法可靠支持跨进程恢复。
- 多 Worker 各自拥有独立内存，无法天然共享状态。
- 不适合生产环境的持久化执行。

**结论：MemorySaver 适合开发测试，不适合生产运行。**

#### 14.2.3 PostgreSQL Checkpointer

LangGraph 提供 PostgreSQL Checkpointer，用于将执行状态持久化到 PostgreSQL。

典型使用方式：

```python
from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver

async with AsyncPostgresSaver.from_conn_string(
    DATABASE_URL
) as checkpointer:
    await checkpointer.setup()

    graph = builder.compile(
        checkpointer=checkpointer
    )
```

实际项目应根据所安装的 LangGraph 版本确认 API 和依赖版本。

生产环境需要关注：

- Checkpoint 表结构初始化。
- 数据库连接池和连接生命周期。
- 多 Worker 共享同一持久化存储。
- 数据保留、清理和容量控制。
- 数据库备份与恢复。
- Checkpoint 数据的访问权限和敏感信息保护。

#### 14.2.4 thread_id 与 Agent Run 的映射

当前项目已经有 Agent Run 业务模型。

建议明确区分：

| 标识            | 职责                     |
| --------------- | ------------------------ |
| `run_id`        | 业务执行实例 ID          |
| `thread_id`     | LangGraph 执行线程 ID    |
| `checkpoint_id` | 某次具体状态快照 ID      |
| `checkpoint_ns` | Graph 子图或执行命名空间 |

对于当前项目，一个实用的首期设计是：

```python
config = {
    "configurable": {
        "thread_id": str(run.id)
    }
}
```

即一个 Agent Run 对应一个 LangGraph thread。

注意：这是一种项目映射约定，不是 LangGraph 强制要求。将来如果一个业务 Run 需要多个独立 Graph 执行线程，可以再扩展映射关系。

#### 14.2.5 同一个 PostgreSQL 不等于原子一致

这是生产环境最容易误判的地方。

即使以下数据都存放在同一个 PostgreSQL：

- Agent Run
- RunEvent
- 业务订单和退款
- LangGraph Checkpoint

也不代表它们自动处于同一个数据库事务。

例如：

1. Graph 执行退款节点。
2. 退款业务表提交成功。
3. Graph Checkpoint 保存失败。
4. Worker 崩溃。
5. 恢复时重新执行退款节点。

因此，不能依赖 Checkpoint 避免重复业务操作。

必须继续使用：

- 稳定的业务幂等键。
- 数据库唯一约束。
- 业务状态机。
- 外部 API 幂等能力。
- Outbox 等可靠消息机制。

#### 14.2.6 当前项目的推荐架构

```text
Agent Run
   |
   | run_id
   v
LangGraph
   |
   | thread_id = run_id
   v
PostgreSQL Checkpointer
   |
   v
Checkpoint 持久化

另外：

Agent Run / RunEvent
   |
   v
业务 PostgreSQL

订单 / 退款 / 审批
   |
   v
业务事务与幂等保护
```

各层职责：

- Agent Run：业务执行生命周期。
- LangGraph Checkpointer：Graph 内部状态恢复。
- RunEvent：执行过程展示和事件追踪。
- 业务数据库：业务事实和状态。
- 幂等机制：防止恢复执行造成重复副作用。

#### 14.2.7 本节核心结论

1. MemorySaver 适合开发和测试。
2. PostgreSQL Checkpointer 适合生产持久化。
3. 多 Worker 必须共享持久化 Checkpoint 存储。
4. `thread_id` 是恢复执行线程的关键标识。
5. `run_id` 与 `thread_id` 应明确映射。
6. 同一个数据库不意味着 Checkpoint 与业务操作原子一致。
7. Checkpoint 解决执行状态恢复，幂等机制解决业务副作用重复。



### 14.3 Checkpoint 与 Agent Run 的生命周期集成

#### 14.3.1 两套生命周期必须明确分工

当前项目已经存在 Agent Run 生命周期：

```text
queued → running → completed
                  → failed
                  → cancelled
                  → expired
```

接入 Checkpoint 后，不应该再创建一套独立的业务 Run 状态机。

两者职责：

| 模块         | 管理内容                       |
| ------------ | ------------------------------ |
| Agent Run    | 业务执行状态和生命周期         |
| LangGraph    | Graph 内部节点执行与 State     |
| Checkpointer | Graph State 快照持久化         |
| RunEvent     | 执行过程事件                   |
| Worker       | 执行调度、租约、恢复和异常处理 |

**Agent Run 是业务执行的权威记录，Checkpoint 是恢复 Graph 执行的依据。**

#### 14.3.2 Run 创建时建立 thread_id 映射

建议首期采用：

```python
thread_id = str(run.id)

config = {
    "configurable": {
        "thread_id": thread_id
    }
}
```

生命周期：

1. 创建 Agent Run。
2. 获得 `run_id`。
3. 将 `run_id` 映射为 `thread_id`。
4. Worker 加载 Run。
5. 使用对应的 thread_id 执行 Graph。
6. Checkpointer 自动保存 Graph State。

同一个 Agent Run 恢复时必须使用原 thread_id。

不能在 Worker 重启时重新生成 thread_id，否则就会创建一条新的 Graph 执行线程，无法找到原来的 Checkpoint。

#### 14.3.3 首次执行与恢复执行

首次执行：

```python
result = await graph.ainvoke(
    initial_state,
    config=config,
)
```

恢复执行：

```python
result = await graph.ainvoke(
    None,
    config=config,
)
```

这里展示的是普通状态恢复的基本形式。

实际恢复还需要根据中断类型、Graph State 和业务状态决定是否传入新的输入。

核心区别：

- 首次执行：提供初始 State。
- 恢复执行：使用已有 thread_id 加载持久化状态。
- 人工审批后继续：可以向已有线程提供恢复输入。
- 不允许通过重新创建 Graph 线程来冒充恢复。

#### 14.3.4 Worker 崩溃后的恢复流程

假设：

1. Agent Run 已经进入 running。
2. Graph 执行了若干节点。
3. Checkpoint 已成功保存。
4. Worker 突然崩溃。
5. Run 租约过期。
6. 另一个 Worker 重新领取该 Run。

正确流程：

```text
Worker A
   |
   v
执行 Graph
   |
   v
保存 Checkpoint
   |
   v
Worker 崩溃
   |
   v
Run 租约过期
   |
   v
Worker B 重新领取
   |
   v
检查 Run 状态和租约
   |
   v
使用原 thread_id
   |
   v
恢复 Graph
```

必须注意：

- 恢复前验证 Run 仍允许执行。
- 验证 Worker 当前持有有效租约。
- 使用原 thread_id。
- 检查业务副作用是否已经完成。
- 不允许旧 Worker 在租约失效后继续提交结果。

#### 14.3.5 Checkpoint 与 Run 状态不一致怎么办？

可能出现：

| Agent Run | Checkpoint     | 处理                                        |
| --------- | -------------- | ------------------------------------------- |
| running   | 有可恢复状态   | 检查租约后恢复                              |
| queued    | 无 Checkpoint  | 首次执行                                    |
| completed | 仍有未完成状态 | 禁止重复执行，记录不一致                    |
| failed    | 有 Checkpoint  | 按业务重试策略决定是否创建新 Run 或显式恢复 |
| cancelled | 有 Checkpoint  | 禁止自动继续                                |
| expired   | 有 Checkpoint  | 根据过期策略处理                            |

最重要的原则：

**不能仅凭 Checkpoint 判断业务 Run 是否可以继续执行。**

例如 Run 已经 completed，但 Checkpoint 中仍存在待执行节点，不能因此重新执行 Graph。

#### 14.3.6 租约与 Fencing Token 仍然有效

Checkpoint 不会替代现有 Worker 的并发控制。

假设：

- Worker A 领取 Run，获得 fencing token = 10。
- Worker A 执行期间租约过期。
- Worker B 重新领取 Run，获得 fencing token = 11。
- Worker A 恢复执行或迟到提交。

Worker A 必须被拒绝。

所有重要写入仍然需要校验：

- Run 状态。
- 当前租约所有者。
- fencing token。
- 必要时校验当前执行版本。

Checkpoint 保存成功不代表 Worker 仍然拥有业务执行权。

#### 14.3.7 本节核心结论

1. Agent Run 是业务生命周期的权威记录。
2. 一个 Run 首期映射一个 thread_id。
3. Worker 恢复必须复用原 thread_id。
4. Checkpoint 用于恢复 Graph State，不负责业务状态裁决。
5. Run 终态不能因为 Checkpoint 尚有待执行任务而被重新打开。
6. Worker 租约和 fencing token 不能因为接入 Checkpoint 而取消。
7. 恢复执行必须考虑已经发生的业务副作用，避免重复退款、重复审批等操作。



### 14.4 中断恢复、人工审批与 Command(resume)

#### 14.4.1 interrupt() 的作用

LangGraph 提供 `interrupt()`，允许 Graph 在执行过程中主动暂停。

典型场景：

- 退款金额超过自动审批阈值。
- 需要人工确认退货申请。
- 需要管理员批准高风险操作。
- Agent 生成方案后，需要人工确认才能执行。

基本流程：

```text
Graph 执行
    |
    v
到达人工审批节点
    |
    v
interrupt()
    |
    v
保存 Checkpoint
    |
    v
Graph 暂停
    |
    v
等待人工审批
    |
    v
Command(resume=...)
    |
    v
恢复 Graph
```

`interrupt()` 不等于抛出异常，也不是结束整个 Agent Run。

它表示 Graph 进入可恢复的中断状态。

#### 14.4.2 interrupt() 基本用法

```python
from langgraph.types import interrupt

async def approval_node(state):
    decision = interrupt({
        "type": "refund_approval",
        "refund_id": state["refund_id"],
        "amount": state["amount"],
        "reason": state["reason"],
    })

    return {
        "approved": decision["approved"],
        "approval_reason": decision.get("reason"),
    }
```

这里向外部传递审批所需的信息。

注意：

- `interrupt()` 会暂停当前 Graph。
- Checkpointer 保存可恢复状态。
- 暂停信息可以通过 Graph 状态和中断信息供审批界面展示。
- 人工审批结果通过 resume 输入传回 Graph。

#### 14.4.3 使用 Command(resume=...) 恢复

恢复时必须使用原来的 `thread_id`。

```python
from langgraph.types import Command

config = {
    "configurable": {
        "thread_id": str(run.id)
    }
}

result = await graph.ainvoke(
    Command(
        resume={
            "approved": True,
            "reason": "符合退款政策",
        }
    ),
    config=config,
)
```

拒绝审批也可以恢复：

```python
result = await graph.ainvoke(
    Command(
        resume={
            "approved": False,
            "reason": "不符合退款条件",
        }
    ),
    config=config,
)
```

这里的 `Command(resume=...)` 是向暂停的 Graph 提供恢复输入，而不是创建新的执行线程。

#### 14.4.4 最重要的坑：节点可能重新执行

假设一个节点：

```python
async def approval_node(state):
    await refund_service.create_refund(
        state["refund_id"]
    )

    decision = interrupt({
        "refund_id": state["refund_id"]
    })

    return {
        "approved": decision["approved"]
    }
```

问题：

1. 首次执行，退款操作成功。
2. 执行到 `interrupt()`，Graph 暂停。
3. 人工审批。
4. 使用 `Command(resume=...)` 恢复。
5. 节点从头重新执行。
6. 退款操作可能再次发生。

因此，**不能把不可幂等的业务副作用放在 interrupt() 之前。**

推荐调整：

```python
async def approval_node(state):
    decision = interrupt({
        "refund_id": state["refund_id"],
        "amount": state["amount"],
    })

    return {
        "approved": decision["approved"],
        "approval_reason": decision.get("reason"),
    }
```

审批完成后，再进入独立的退款执行节点。

#### 14.4.5 推荐的审批节点拆分

```text
prepare_refund
      |
      v
approval_node
      |
      v
interrupt()
      |
      | 等待人工审批
      v
Command(resume=...)
      |
      v
validate_approval
      |
      +---- 拒绝 ---> refund_rejected
      |
      +---- 通过 ---> execute_refund
                           |
                           v
                     refund_completed
```

这样可以明确区分：

- 审批请求。
- 人工决策。
- 决策校验。
- 真实业务副作用。

`execute_refund` 必须继续使用业务幂等键、数据库约束和业务状态机保护。

#### 14.4.6 interrupt() 不负责审批安全

需要特别注意：

Graph 收到的 resume 数据不能直接视为可信审批结果。

例如：

```python
{
    "approved": True
}
```

不能证明审批人真的有审批权限。

生产环境必须由业务后端完成：

1. 验证当前用户身份。
2. 验证用户拥有对应审批权限。
3. 验证审批记录属于当前 Run。
4. 验证审批仍处于 pending。
5. 防止重复审批。
6. 持久化审批人、审批结果和时间。
7. 只有业务审批成功后，才允许恢复 Graph。

**真正的审批事实应该保存在业务数据库中，而不是只保存在 Graph State 中。**

#### 14.4.7 本节核心结论

1. `interrupt()` 用于暂停 Graph，等待外部输入。
2. `Command(resume=...)` 用于向原 Graph 提供恢复输入。
3. 恢复时必须使用原来的 `thread_id`。
4. 中断节点可能从头重新执行。
5. 不可幂等副作用不能放在 interrupt() 之前。
6. 人工审批必须经过后端身份、权限和状态校验。
7. Checkpoint 保存的是执行状态，业务数据库保存的才是审批事实。 



### 14.5 人工审批与 Checkpoint 的一致性设计

#### 14.5.1 为什么审批和 Graph 恢复会出现不一致？

人工审批涉及两套独立状态：

**业务审批状态**

```text
pending → approved
        → rejected
```

**LangGraph 执行状态**

```text
running → interrupted
        → resumed
        → completed
```

两者不是同一个状态机。

典型故障：

1. 用户点击审批通过。
2. 后端将审批记录更新为 approved。
3. 数据库事务提交成功。
4. 调用 `Command(resume=...)`。
5. Worker 崩溃，Graph 没有成功恢复。

此时：

- 业务审批已经成功。
- Graph 仍然处于 interrupted。
- 用户不能重新审批。
- 系统必须能够自动恢复 Graph。

#### 14.5.2 正确设计：审批事务与 Graph 恢复解耦

推荐流程：

```text
用户提交审批
      |
      v
后端权限校验
      |
      v
数据库事务
  ├── 更新审批记录
  ├── 写入审批结果
  └── 写入 Outbox 事件
      |
      v
事务提交
      |
      v
Outbox Worker
      |
      v
恢复原 thread_id
      |
      v
Command(resume=...)
      |
      v
Graph 继续执行
```

关键原则：

- 审批结果必须先持久化。
- Outbox 事件必须与审批结果在同一个数据库事务中提交。
- Graph 恢复可以异步执行。
- 恢复失败可以重试。
- 不要求用户重复审批。

#### 14.5.3 防止重复审批

不能只依赖前端禁用按钮。

后端必须保证审批状态只能从 pending 转换一次。

例如：

```sql
UPDATE approval_requests
SET
    status = 'approved',
    approved_by = :user_id,
    approved_at = NOW()
WHERE id = :approval_id
  AND status = 'pending'
RETURNING id;
```

判断结果：

- 返回一条记录：本次审批成功。
- 返回零条记录：审批已经处理或状态不允许变更。

实际系统还应检查：

- 当前用户是否有审批权限。
- 审批记录是否属于当前租户。
- 审批是否对应当前 Agent Run。
- 审批是否已过期。
- 是否存在重复请求。

数据库状态条件更新才是防止并发重复审批的核心保障。

#### 14.5.4 Outbox 保证审批结果可靠传递

假设审批成功后，直接调用 Graph 恢复：

```python
await approval_service.approve(approval_id)

await graph.ainvoke(
    Command(resume=decision),
    config=config,
)
```

存在问题：

审批提交成功，但 Graph 恢复调用失败，系统可能丢失恢复任务。

改成 Outbox：

```python
async with session.begin():
    approval = await approve_once(
        approval_id,
        user_id,
    )

    await create_outbox_event(
        event_type="approval.completed",
        aggregate_id=approval.id,
        payload={
            "run_id": str(approval.run_id),
            "approval_id": str(approval.id),
            "decision": approval.status,
        },
    )
```

审批与 Outbox 同事务提交。

Outbox Worker 负责：

1. 领取待处理事件。
2. 获取对应 Agent Run。
3. 验证 Run 仍允许恢复。
4. 使用原 thread_id。
5. 调用 `Command(resume=...)`。
6. 成功后记录事件处理结果。
7. 失败后按策略重试。

#### 14.5.5 Graph 恢复也需要幂等设计

需要注意一个容易忽略的问题：

Outbox 至少一次投递，意味着同一个恢复任务可能被执行多次。

不能仅依赖 Outbox 的状态防止重复恢复。

建议：

- 为审批决策建立唯一标识。
- 每个审批只允许产生一个有效决策。
- 恢复前检查业务 Run 状态。
- 对恢复任务建立持久化状态和租约。
- 业务副作用继续使用独立幂等键。
- 防止多个 Worker 同时恢复同一个 Run。

如果恢复调用成功但 Outbox 完成状态尚未提交，Worker 可能再次领取任务。因此恢复流程必须能够处理重复投递。

#### 14.5.6 恢复成功与审批成功是两个不同事实

建议明确区分：

| 状态                | 含义                             |
| ------------------- | -------------------------------- |
| approval = approved | 人工审批已经通过                 |
| resume = pending    | Graph 恢复任务尚未完成           |
| resume = processing | Worker 正在恢复 Graph            |
| resume = completed  | Graph 恢复调用已经成功           |
| resume = failed     | 恢复任务失败，等待重试或人工处理 |

不能因为 Graph 恢复失败，就把已经成功的审批改回 pending。

也不能因为审批通过，就直接将 Agent Run 改成 completed。

#### 14.5.7 当前项目的推荐架构

```text
Approval API
    |
    v
权限与状态校验
    |
    v
PostgreSQL Transaction
    |
    ├── Approval
    |
    └── Outbox
          |
          v
      Outbox Worker
          |
          v
      Agent Run 校验
          |
          v
      原 thread_id
          |
          v
      Command(resume=...)
          |
          v
      LangGraph Checkpointer
          |
          v
      Graph 继续执行
```

各层职责：

- Approval：保存人工审批事实。
- Outbox：保证恢复任务可靠产生。
- Outbox Worker：执行恢复调度。
- Agent Run：控制业务生命周期。
- Checkpointer：恢复 Graph State。
- 幂等机制：防止重复业务副作用。

#### 14.5.8 本节核心结论

1. 审批状态与 Graph 状态是两套独立状态机。
2. 审批结果必须先可靠持久化。
3. 审批记录和 Outbox 事件应在同一个事务中提交。
4. 前端禁用按钮不能代替后端并发控制。
5. Outbox 解决可靠投递，不自动保证 Graph 恢复 exactly-once。
6. 恢复操作必须考虑重复投递和 Worker 崩溃。
7. 审批成功不能因为 Graph 恢复失败而回滚。
8. Checkpoint、业务状态、审批记录各自有明确职责。

### 14.6 Checkpoint 历史、状态回溯与故障恢复策略

#### 14.6.1 什么是历史 Checkpoint？

LangGraph 不仅可以保存当前 Graph State，也可以保留同一个 thread 下的历史 Checkpoint。

每个 Checkpoint 对应某个时间点的 Graph 状态。

可以用于：

- 查看历史执行状态。
- 分析 Graph 在哪个节点出现异常。
- 定位 State 的变化过程。
- 从历史状态创建新的执行分支。
- 辅助故障排查和恢复。

注意：历史 Checkpoint 是执行状态快照，不是完整业务审计日志。

#### 14.6.2 查看当前状态

LangGraph 提供 `get_state()`：

```python
state = await graph.aget_state(config)

print(state.values)
print(state.next)
print(state.config)
```

常用字段：

| 字段         | 含义                   |
| ------------ | ---------------------- |
| `values`     | 当前 Graph State       |
| `next`       | 接下来准备执行的节点   |
| `config`     | 对应 Checkpoint 的配置 |
| `metadata`   | Checkpoint 元数据      |
| `created_at` | Checkpoint 创建时间    |

可以通过它判断：

- Graph 当前保存了什么状态。
- 是否还有待执行节点。
- 当前执行是否处于中断状态。
- 对应的 Checkpoint 是哪个。

#### 14.6.3 查看历史状态

LangGraph 提供 `get_state_history()`：

```python
async for snapshot in graph.aget_state_history(config):
    print(snapshot.values)
    print(snapshot.next)
    print(snapshot.config)
```

可以遍历某个 thread 的历史快照。

典型用途：

1. 找到某次异常之前的 Checkpoint。
2. 对比异常前后的 Graph State。
3. 确认哪个节点修改了关键状态。
4. 分析执行路径。
5. 为受控恢复提供依据。

历史状态查询不应该直接修改生产业务数据。

#### 14.6.4 Time Travel：从历史状态重新执行

LangGraph 支持从历史 Checkpoint 重新执行。

基本思路：

1. 找到目标历史 Checkpoint。
2. 获取对应的 checkpoint config。
3. 使用该 config 重新调用 Graph。
4. Graph 从对应历史状态继续执行。

例如：

```python
history = [
    snapshot
    async for snapshot in graph.aget_state_history(config)
]

target = history[2]

result = await graph.ainvoke(
    None,
    config=target.config,
)
```

具体历史记录的选择必须经过业务判断。

从历史 Checkpoint 重新执行时，可能形成新的执行分支，而不是简单地删除后续所有历史记录。

#### 14.6.5 回到历史状态不等于业务回滚

这是本节最重要的知识点。

假设执行过程：

```text
节点 A：查询订单
   |
   v
节点 B：创建退款
   |
   v
Checkpoint B
   |
   v
节点 C：生成通知
   |
   v
节点 D：执行异常
```

此时从节点 B 之前的 Checkpoint 重新执行：

- Graph 可能再次进入退款节点。
- 退款 API 不会因为 Graph 回溯而自动撤销之前的退款。
- 数据库已经提交的业务事务也不会自动回滚。
- 外部消息也不会自动撤回。

因此：

**Graph Time Travel 是执行状态回溯，不是现实世界业务事务回滚。**

#### 14.6.6 生产环境的安全恢复策略

恢复前必须检查：

1. Agent Run 当前状态。
2. 当前 Worker 租约和 fencing token。
3. 历史 Checkpoint 对应的 Graph State。
4. 已经完成的业务操作。
5. 外部 API 是否已经产生副作用。
6. 是否存在待处理的 Outbox 事件。
7. 是否可以安全重试。

根据检查结果选择：

| 故障类型         | 推荐处理                       |
| ---------------- | ------------------------------ |
| Graph State 丢失 | 从有效 Checkpoint 恢复         |
| 节点执行失败     | 根据节点幂等性决定重试         |
| 退款已经成功     | 查询业务退款状态，禁止重复退款 |
| 审批已经成功     | 使用已持久化审批结果恢复 Graph |
| Worker 崩溃      | 重新领取 Run，校验租约后恢复   |
| 历史状态存在异常 | 先分析业务事实，再执行受控恢复 |

#### 14.6.7 Checkpoint 与 RunEvent 的区别

| 对比                 | Checkpoint       | RunEvent         |
| -------------------- | ---------------- | ---------------- |
| 核心作用             | 保存 Graph State | 记录执行事件     |
| 数据形态             | 状态快照         | 事件记录         |
| 主要消费者           | LangGraph        | 前端时间线、审计 |
| 是否用于恢复         | 是               | 否               |
| 是否记录业务事实     | 不负责           | 不负责           |
| 是否适合展示执行轨迹 | 辅助             | 是               |

两者可以互相补充，但不能相互替代。

#### 14.6.8 本节核心结论

1. `get_state()` 查看当前 Graph 状态。
2. `get_state_history()` 查看历史 Checkpoint。
3. Time Travel 可以从历史状态重新执行。
4. 历史状态重新执行可能产生新的执行分支。
5. Checkpoint 回溯不会撤销真实业务副作用。
6. 生产恢复必须先检查业务事实。
7. RunEvent 负责执行轨迹，Checkpoint 负责状态恢复。
8. 任何可能重复执行的业务节点都必须具备幂等保护。

### 14.7 Checkpoint 清理、数据保留与生产环境运维

#### 14.7.1 为什么需要 Checkpoint 清理？

Checkpoint 会随着 Graph 执行不断增长。

一个长期运行的 Agent 系统可能产生：

- 大量 Agent Run。
- 每个 Run 多个 Checkpoint。
- 多个历史执行分支。
- 大量 Graph State。
- 中断和恢复产生的历史快照。

如果不进行管理，可能导致：

1. 数据库持续膨胀。
2. PostgreSQL 存储成本增加。
3. 备份和恢复时间变长。
4. 查询和维护成本增加。
5. 敏感信息长期滞留。

因此，Checkpoint 必须有明确的数据保留策略。

#### 14.7.2 Checkpoint 保留策略

不能简单地认为 Run completed 就应该立即删除 Checkpoint。

建议根据 Run 状态和业务要求制定策略：

| Run 状态    | 建议策略               |
| ----------- | ---------------------- |
| queued      | 保留                   |
| running     | 保留                   |
| interrupted | 必须保留               |
| failed      | 根据重试和排障要求保留 |
| completed   | 保留一段时间后清理     |
| cancelled   | 根据审计要求保留       |
| expired     | 根据恢复和审计要求清理 |

还需要考虑：

- 是否仍有待处理的 Outbox 事件。
- 是否存在未完成的审批。
- 是否处于人工故障排查阶段。
- 是否有法律或审计保留要求。
- 是否需要支持历史执行回放。

#### 14.7.3 不要只按时间删除 Checkpoint

危险示例：

```sql
DELETE FROM checkpoints
WHERE checkpoint_ts < NOW() - INTERVAL '30 days';
```

问题：

- 可能删除仍在执行的 Run 的恢复状态。
- 可能删除 interrupted Run 的关键状态。
- 可能删除正在进行审批的 Graph 状态。
- 可能破坏历史恢复能力。

推荐先通过业务 Run 表筛选符合清理条件的 Run，再执行受控清理。

例如：

```text
completed / cancelled / expired
       |
       v
超过保留期限
       |
       v
没有待处理审批
       |
       v
没有待处理恢复任务
       |
       v
确认不再需要恢复
       |
       v
进入清理流程
```

#### 14.7.4 清理任务必须具备并发安全

Checkpoint 清理 Worker 不能与 Graph 执行 Worker 互相干扰。

需要考虑：

- 清理前检查 Run 状态。
- 防止 Run 在清理期间重新进入执行状态。
- 使用事务和必要的行锁保护业务状态。
- 与恢复任务建立明确的互斥规则。
- 清理失败可以重试。
- 清理过程具备审计记录。

对于需要恢复的 Run，清理操作必须拒绝执行。

**不能出现 Graph 正在运行，Checkpoint 却被清理的情况。**

#### 14.7.5 Checkpoint 中的敏感数据

Graph State 可能包含：

- 用户输入。
- 客户姓名和联系方式。
- 订单信息。
- 退款金额。
- 工具调用参数。
- 检索结果。
- 模型生成内容。

因此 Checkpoint 应当按照业务敏感数据管理。

主要措施：

1. 最小化 State 中保存的数据。
2. 不保存不必要的身份证、银行卡等敏感信息。
3. 数据库访问权限最小化。
4. 生产环境启用适当的静态数据加密和传输加密。
5. 对日志和调试输出进行脱敏。
6. 制定明确的数据保留与删除策略。
7. 对 Checkpoint 访问进行审计。

不要把 Checkpoint 当作一个可以随意查看的普通调试缓存。

#### 14.7.6 多租户隔离

当前项目是多租户售后系统。

Checkpoint 访问不能只依赖 thread_id。

例如：

```python
config = {
    "configurable": {
        "thread_id": str(run.id)
    }
}
```

这只能定位 Graph 线程，不能代替权限校验。

正确访问流程：

```text
用户请求
   |
   v
身份认证
   |
   v
获取 tenant_id
   |
   v
查询 Agent Run
   |
   v
校验 tenant_id
   |
   v
校验 Run 所属关系
   |
   v
校验操作者权限
   |
   v
访问对应 Checkpoint
```

需要特别注意：

- 不允许客户端直接指定任意 thread_id 访问其他租户的数据。
- 不允许仅凭 checkpoint_id 获取历史状态。
- 恢复 Graph 前必须重新验证业务权限。
- 管理员跨租户访问也必须有明确授权和审计。

#### 14.7.7 当前项目推荐的运维架构

```text
Agent Run
    |
    v
LangGraph Checkpointer
    |
    v
PostgreSQL
    |
    v
Checkpoint Maintenance Worker
    |
    ├── 检查 Run 状态
    ├── 检查恢复任务
    ├── 检查审批状态
    ├── 检查保留期限
    ├── 执行安全清理
    └── 记录清理审计
```

Checkpoint 清理应当是独立的运维职责，不应该混入普通 Graph 执行逻辑。

另外，LangGraph Checkpointer 的具体表结构和清理能力取决于所使用的版本及实现。生产环境应优先使用官方支持的管理方式，不要假设所有 Checkpoint 存储都能安全地通过直接删除底层表记录完成清理。

#### 14.7.8 本节核心结论

1. Checkpoint 会持续增长，需要保留和清理策略。
2. completed 不代表必须立即删除。
3. interrupted 和 running 状态必须保护。
4. 清理不能只依赖时间条件。
5. 清理 Worker 必须与执行和恢复流程并发安全。
6. Checkpoint 可能包含敏感业务数据。
7. 多租户访问必须校验 tenant_id、Run 归属和操作者权限。
8. Checkpoint 清理属于独立运维职责。

### 14.8 LangGraph Checkpoint 实战接入方案

#### 14.8.1 当前项目的接入目标

当前项目已经具备：

- Agent Run 生命周期管理。
- RunEvent 事件持久化。
- Agent Run Worker。
- Outbox 可靠事件投递。
- 人工审批业务流程。
- PostgreSQL 数据库。
- 售后订单、退款等业务工具。

本次接入不应该重新实现这些基础设施。

目标是：

**在现有 Agent Run 执行架构中接入 LangGraph PostgreSQL Checkpointer，实现 Graph 状态持久化、中断恢复和人工审批恢复。**

#### 14.8.2 整体架构

```text
                Agent API
                    |
                    v
                 Agent Run
                    |
                    v
               Run Worker
                    |
                    v
                 LangGraph
                    |
          +---------+---------+
          |                   |
          v                   v
    Graph State          Business Tools
          |                   |
          v                   v
   PostgreSQL         Business Database
   Checkpointer       Order / Refund
          |
          v
     Checkpoint

另外：

Approval API
     |
     v
Approval Transaction
     |
     +---- Approval Record
     |
     +---- Outbox Event
                |
                v
           Outbox Worker
                |
                v
         Resume Original Graph
```

各模块继续保持职责独立。

#### 14.8.3 Run 与 thread_id 映射

首期采用一个 Agent Run 对应一个 LangGraph thread：

```python
thread_id = str(run.id)

config = {
    "configurable": {
        "thread_id": thread_id
    }
}
```

约束：

- 同一个 Run 始终使用同一个 thread_id。
- 不同 Run 使用不同 thread_id。
- Worker 重启不能重新生成 thread_id。
- 恢复必须找到原有 Checkpoint。
- 不允许客户端直接指定任意 thread_id。

#### 14.8.4 PostgreSQL Checkpointer 接入

使用 LangGraph 官方 PostgreSQL Checkpointer。

核心依赖：

```text
langgraph-checkpoint-postgres
```

异步执行使用：

```python
from langgraph.checkpoint.postgres.aio import (
    AsyncPostgresSaver,
)
```

核心初始化方式：

```python
checkpointer = AsyncPostgresSaver(
    connection_pool
)

await checkpointer.setup()

graph = builder.compile(
    checkpointer=checkpointer
)
```

这里展示架构示意，实际初始化、连接池和关闭方式需要结合项目当前 LangGraph 版本及数据库连接管理方式实现。

生产要求：

- 使用 PostgreSQL 持久化。
- 多 Worker 共享 Checkpoint 存储。
- 正确管理连接池生命周期。
- 初始化表结构。
- 不允许每个请求重复创建数据库连接池。
- 不允许生产环境使用 MemorySaver。

#### 14.8.5 首次执行与恢复执行

首次执行：

```python
result = await graph.ainvoke(
    initial_state,
    config=config,
)
```

恢复执行：

```python
result = await graph.ainvoke(
    None,
    config=config,
)
```

人工审批恢复：

```python
from langgraph.types import Command

result = await graph.ainvoke(
    Command(
        resume=approval_result
    ),
    config=config,
)
```

三种执行方式必须由统一的 Graph 执行服务管理。

不能让 API、Worker 和审批接口分别实现一套 Graph 执行逻辑。

#### 14.8.6 Worker 恢复流程

```text
领取 Agent Run
      |
      v
校验 Run 状态
      |
      v
获取 Worker Lease
      |
      v
校验 Fencing Token
      |
      v
加载原 thread_id
      |
      v
检查 Checkpoint
      |
      +---- 不存在 ----> 首次执行
      |
      +---- 存在 ------> 恢复执行
                           |
                           v
                      持久化事件
                           |
                           v
                      更新 Run 状态
```

关键要求：

- 恢复前必须校验 Run 状态。
- 恢复前必须校验租约。
- 所有重要业务写入继续校验 fencing token。
- Run 终态禁止自动恢复。
- Worker 崩溃后可以重新领取。
- 恢复失败进入明确的重试或失败处理流程。

#### 14.8.7 人工审批恢复流程

```text
用户提交审批
      |
      v
Approval API
      |
      v
数据库事务
  ├── 保存审批结果
  └── 写入 Outbox
      |
      v
Outbox Worker
      |
      v
验证 Agent Run
      |
      v
加载原 thread_id
      |
      v
Command(resume=...)
      |
      v
Graph 继续执行
```

审批记录是业务事实。

Checkpoint 是 Graph 执行状态。

Outbox 是可靠恢复任务的来源。

三者不能相互替代。

#### 14.8.8 需要重点补充的测试

**Checkpoint 基础测试**

- Graph 执行后能够保存 Checkpoint。
- 相同 thread_id 可以加载状态。
- 不同 thread_id 状态相互隔离。
- Worker 重启后可以恢复。
- Checkpoint 数据能够持久化。

**Worker 恢复测试**

- Worker 崩溃后可以重新领取 Run。
- 使用原 thread_id 恢复。
- 过期 Worker 不能提交结果。
- Fencing Token 失效时拒绝写入。
- 已完成 Run 不允许恢复。

**人工审批测试**

- interrupt 后 Graph 能够暂停。
- 审批通过后能够恢复。
- 审批拒绝后走拒绝分支。
- 重复审批不能产生重复决策。
- 审批提交成功但 Graph 恢复失败，可以重试。
- 重复 Outbox 投递不会造成重复业务副作用。

**业务安全测试**

- 退款节点具有幂等保护。
- 恢复不会重复创建退款。
- 跨租户不能访问其他 Run 的 Checkpoint。
- RunEvent 与 Graph 执行结果保持业务语义一致。

#### 14.8.9 本章最终架构原则

1. Agent Run 管理业务执行生命周期。
2. LangGraph 管理 Graph 节点执行。
3. PostgreSQL Checkpointer 管理 Graph State 持久化。
4. RunEvent 管理执行轨迹。
5. Outbox 管理可靠恢复任务。
6. Approval 表管理人工审批事实。
7. Lease 和 Fencing Token 管理 Worker 执行权。
8. 业务幂等机制保护外部副作用。
9. Checkpoint 不能替代业务数据库。
10. Graph 恢复不能绕过业务权限和状态校验。



## 15. 人工审批与前端审批页

### 15.1 人工审批的本质

人工审批（Human-in-the-Loop）是指 Agent 在执行高风险操作前暂停自动执行，将决策权交给人类，由人类批准、拒绝或撤销后，再决定是否继续执行。

人工审批不是简单地在前端增加一个确认按钮，而是一个完整的后端业务流程。

核心流程：

1. Agent 执行到高风险操作。
2. 后端创建 Approval 记录。
3. Graph 通过 `interrupt()` 暂停执行。
4. 前端展示待审批事项。
5. 审批人提交批准或拒绝。
6. 后端校验审批权限和当前状态。
7. 批准后创建恢复任务，由 Worker 恢复 Graph。
8. 拒绝后结束对应执行流程。

**核心原则：审批决策由人类完成，Agent 恢复由后端 Worker 完成。**

### 15.2 审批决策与 Graph 恢复是两个阶段

审批决策和 Graph 恢复不能混为一谈。

**阶段一：审批决策**

负责：

- 验证审批人身份和权限。
- 验证 Approval 是否属于当前租户。
- 检查审批状态是否仍然为 pending。
- 记录 approved、rejected 或 cancelled。
- 生成对应的审批事件。
- 批准时创建恢复任务。

**阶段二：Graph 恢复**

负责：

- Worker 获取恢复任务。
- 校验任务 Lease 和 fencing token。
- 获取原 Run 和原 Checkpoint。
- 恢复 Graph 执行。
- 执行被批准的工具调用。
- 更新 Run、Approval 和相关业务状态。

二者分离的原因：

- HTTP 请求不能承担长时间的 Graph 执行。
- 审批接口不应该直接执行高风险业务副作用。
- Worker 崩溃后可以通过恢复任务重新接管。
- 审批决策可以先持久化，再异步恢复执行。

**审批接口负责作出决策，Worker 负责继续执行。**

### 15.3 审批接口必须具备服务端校验

前端隐藏按钮不等于安全控制。

所有审批规则必须由后端校验。

重点包括：

1. **身份认证**：确认当前操作者是谁。
2. **权限校验**：操作者是否拥有 `agent:approve` 权限。
3. **租户隔离**：Approval 是否属于当前租户。
4. **资源归属**：Approval、Run 和业务对象之间的关联是否合法。
5. **状态校验**：只有 pending 状态允许决策。
6. **职责分离**：必要时禁止申请人审批自己的请求。
7. **参数快照**：审批对象应基于服务端持久化的参数快照，而不是信任前端重新提交的参数。

尤其要注意：

审批通过的应该是服务端记录的那份操作内容，而不是前端临时传入的一组参数。

否则攻击者可能在审批时篡改退款金额、订单号或其他高风险参数。

### 15.4 并发审批与幂等性

审批接口必须考虑重复请求和并发决策。

例如：

- 用户连续点击两次批准。
- 两个管理员同时批准。
- 一个管理员批准，另一个管理员拒绝。
- 审批请求超时后，前端重新提交。

需要保证：

**相同决策重复提交：幂等。**

相同决策重复请求不能创建多次恢复任务，也不能重复执行业务副作用。

**相反决策并发提交：只能有一个成功。**

例如：

- 第一个请求将 pending 更新为 approved。
- 第二个请求发现状态已经不是 pending。
- 第二个请求应返回冲突，而不能覆盖第一个决策。

实现时应结合：

- 数据库事务。
- 行级锁或条件更新。
- 唯一约束。
- 明确的状态机。
- 幂等响应。

不能只依赖前端按钮禁用，因为并发请求可能来自多个浏览器、多个管理员或直接调用 API。

### 15.5 审批恢复必须交给 Worker

批准审批不代表应该在 API 请求中直接恢复 Graph。

正确流程：

1. 审批事务内更新 Approval 状态。
2. 同一事务内创建 RecoveryTask。
3. API 返回审批结果。
4. Worker 领取 RecoveryTask。
5. Worker 校验 Lease、fencing token 和 Run 执行权。
6. Worker 使用原 Checkpoint 恢复 Graph。
7. Graph 继续执行后续步骤。

这样可以避免：

- HTTP 请求超时导致执行状态不明确。
- API 进程退出导致恢复中断。
- 多个 Worker 同时恢复同一个 Run。
- 旧 Worker 在失去执行权后继续写入状态。

恢复时应继续使用原 attempt 和原 thread，而不是把审批恢复误认为一次新的用户重试。

**审批恢复是原执行过程的延续，不是创建一个全新的执行过程。**

### 15.6 前端审批页的职责

前端审批页主要负责：

- 展示待审批列表。
- 展示审批详情。
- 展示申请人、申请时间和过期时间。
- 展示待执行的操作及参数快照。
- 提供批准、拒绝等操作。
- 展示审批结果和当前状态。
- 展示与 Run 时间线的关联信息。

前端需要处理：

1. 加载状态。
2. 空列表状态。
3. 请求失败状态。
4. 分页和筛选。
5. 重复点击。
6. 审批状态变化。
7. 决策成功后的反馈。
8. 详情与列表状态同步。

前端不应该负责：

- 判断当前用户是否真的有审批权限。
- 决定审批是否有效。
- 修改服务端审批状态。
- 直接恢复 Graph。
- 自己执行退款、换货等高风险业务操作。

前端是审批交互入口，不是审批安全边界。

### 15.7 审批状态与执行状态不能混淆

Approval 和 Agent Run 是两个不同的状态机。

**Approval 状态**描述人类决策：

- pending：等待审批。
- approved：已批准。
- rejected：已拒绝。
- expired：已过期。
- cancelled：已撤销。

**Run 状态**描述 Agent 执行：

- queued：等待执行。
- running：执行中。
- interrupted：等待人工决策。
- recovering：恢复执行中。
- completed：执行完成。
- failed：执行失败。
- cancelled：执行取消。

二者有关联，但不能相互替代。

例如：

- Approval 已 approved，不代表 Run 已 completed。
- Approval 已 rejected，Run 应根据业务规则结束或取消。
- Approval 已 expired，不代表只更新 Approval 就足够，还要处理关联任务和业务流程。
- Approval 已 approved，但 Worker 尚未恢复时，Run 可能仍处于 interrupted 或等待恢复的状态。

**审批结果是决策事实，Run 状态是执行事实。**

### 15.8 本章工程原则

1. 人工审批是后端业务能力，不是前端弹窗。
2. Graph 通过 interrupt 暂停，审批后通过恢复机制继续执行。
3. 审批决策与 Graph 恢复必须分离。
4. 审批权限、租户隔离和资源归属必须由服务端校验。
5. 审批参数以服务端持久化快照为准，不能信任前端重新提交的参数。
6. 重复决策必须幂等，相反决策必须冲突。
7. 审批与恢复任务应在事务边界内保持一致。
8. Worker 恢复必须有 Lease 和 fencing token 保护。
9. 审批恢复沿用原 attempt 和原 thread。
10. 前端负责交互，后端负责安全与业务状态。
11. Approval 状态与 Run 状态必须分别建模。
12. 审批超时、撤销、拒绝和恢复失败都必须有明确的状态收敛策略。

**最终理解：人工审批不是让 Agent 停下来等用户点按钮，而是建立一套具备权限控制、持久化、幂等、并发保护和异步恢复能力的企业级人工决策机制。**

建议按「数据模型 → 摄取链路 → 检索/引用 → Agent 工具 → 前端」的顺序阅读，不要从 API 层开始。核心只有 7 个文件。

## 16. 执行轨迹控制台扩展

### 16.1 执行轨迹控制台的定位

#### 16.1.1 为什么需要执行轨迹控制台

普通聊天界面主要展示：

- 用户输入。
- Agent 最终回答。
- 对话历史。

但企业级 Agent 一次 Run 内部可能经历：

- 模型调用。
- Tool 调用。
- 多个 Graph Node。
- RAG 检索。
- 人工审批。
- Checkpoint 恢复。
- Worker 重试。
- 异常和超时。

只看最终回答，无法知道 Agent 是如何得到结果的，也无法定位执行失败的位置。

执行轨迹控制台（Trace Console）就是用于观察、追踪和分析一次 Agent Run 完整执行过程的管理界面。

#### 16.1.2 执行轨迹控制台的核心能力

主要包括：

1. **执行概览**：Run ID、状态、开始时间、结束时间、总耗时。
2. **步骤追踪**：每个 Graph Node 的执行情况。
3. **模型调用**：模型名称、调用状态、耗时及相关信息。
4. **工具调用**：工具名称、输入参数、输出结果、执行状态。
5. **事件时间线**：按时间顺序展示 RunEvent。
6. **异常诊断**：错误类型、错误信息、失败步骤。
7. **执行关联**：Run、Attempt、Thread、Checkpoint、ToolExecution 之间的关系。

目标是能够回答：

- Agent 执行了哪些步骤？
- 哪一步耗时最长？
- 哪个工具调用失败？
- 是否发生过人工审批？
- 是否发生过 Worker 恢复？
- 最终结果是如何产生的？

#### 16.1.3 必须明确的数据职责边界

执行轨迹控制台不是一个新的事实存储系统，而是多个数据源的统一展示入口。

| 数据来源      | 核心职责                   |
| ------------- | -------------------------- |
| AgentRun      | 业务执行实例及生命周期     |
| RunEvent      | 执行过程中的事件记录       |
| Checkpoint    | LangGraph 内部状态持久化   |
| ToolExecution | 工具调用执行记录及幂等控制 |
| 业务数据库    | 订单、退款、换货等业务事实 |
| Approval      | 人工审批决策记录           |

特别注意：

- RunEvent 不等于 Checkpoint。
- Checkpoint 不等于业务审计日志。
- ToolExecution 不等于业务操作最终结果。
- 前端时间线不应该成为业务事实的唯一来源。

#### 16.1.4 为什么必须保留完整执行过程

假设一次退款 Agent 执行失败。

只看到最终状态 `failed`，无法确定问题发生在哪里。

完整轨迹可能是：

1. Run 创建成功。
2. Agent 开始执行。
3. 查询订单成功。
4. RAG 检索成功。
5. 生成退款方案。
6. 进入人工审批。
7. 审批通过。
8. Worker 恢复执行。
9. 退款工具调用失败。

通过执行轨迹，可以快速定位失败步骤，而不必仅凭最终结果猜测原因。

#### 16.1.5 可观测性与执行控制必须分离

执行轨迹控制台首先是观察和诊断系统。

它可以展示：

- 当前执行状态。
- 历史事件。
- 工具调用结果。
- 错误信息。
- 恢复记录。

但展示了某个状态，并不意味着前端可以直接修改该状态。

例如：

- 看到工具失败，不代表可以直接重试。
- 看到 Run 卡住，不代表可以直接将其标记为 completed。
- 看到 Checkpoint，不代表可以绕过 Worker 恢复流程。
- 看到退款失败，不代表可以直接重新发起退款。

任何执行控制操作都必须经过后端权限、状态机、幂等性和执行权校验。

#### 16.1.6 本节工程原则

1. 执行轨迹控制台面向完整 Run，而不是单纯展示聊天消息。
2. 必须能够追踪一次 Run 的步骤、工具调用、事件和异常。
3. RunEvent 是执行事件记录，不是 Graph 状态快照。
4. Checkpoint 是 Graph 状态持久化，不是业务事实。
5. 业务数据库仍然是业务状态的事实来源。
6. 轨迹数据应支持问题定位和执行分析。
7. 可观测性与执行控制必须分离。
8. 任何重试、恢复或取消操作都必须经过后端安全校验。

**最终理解：执行轨迹控制台的核心价值，是让 Agent 的执行过程可见、可追踪、可诊断，而不是让前端绕过后端直接控制 Agent。**

### 16.2 执行轨迹的数据模型与事件关联

#### 16.2.1 Run 是执行轨迹的主聚合入口

一次 Agent Run 可能包含：

- 多个执行步骤。
- 多次模型调用。
- 多个工具调用。
- 多条 RunEvent。
- 多次人工审批。
- 多次 Worker 恢复。
- 多个 Checkpoint。

因此，轨迹控制台应以 `run_id` 作为主要查询入口。

通过 Run ID，可以关联一次业务执行过程中的不同数据。

注意：

Run 是业务执行实例，不代表所有关联记录都必须存储在 Run 表中。

#### 16.2.2 核心数据模型及职责

| 数据模型      | 职责                   | 主要关联                      |
| ------------- | ---------------------- | ----------------------------- |
| AgentRun      | 执行实例及生命周期     | run_id                        |
| RunEvent      | 执行过程事件           | run_id、attempt               |
| ToolExecution | 工具调用执行记录       | run_id、attempt、tool_call_id |
| Approval      | 人工审批决策           | run_id、approval_id           |
| Checkpoint    | Graph 状态快照         | thread_id、checkpoint_id      |
| 业务数据      | 订单、退款、换货等事实 | 业务对象 ID                   |

不同数据模型有不同职责，不能为了方便展示而将它们混成一个状态表。

#### 16.2.3 Attempt 是执行轮次的重要维度

同一个 Run 可能因为 Worker 崩溃、任务接管等原因经历多次执行尝试。

因此，只使用 `run_id` 不足以区分所有执行轮次。

例如：

| run_id  | attempt | tool_call_id | 结果       |
| ------- | ------: | ------------ | ---------- |
| run_001 |       1 | call_001     | started    |
| run_001 |       1 | call_002     | completed  |
| run_001 |       1 | call_003     | failed     |
| run_001 |       1 | call_003     | 接管后恢复 |

执行接管与用户主动重试需要区分：

- Worker 接管：沿用原 attempt 和 thread。
- 用户主动 retry：创建新的 attempt 和 thread。

因此，轨迹查询应保留 Attempt 维度，不能仅凭时间戳或工具名称区分执行记录。

#### 16.2.4 ToolExecution 与 RunEvent 的关联

两者不能混为一谈。

**ToolExecution：**

- 记录工具调用执行情况。
- 支持工具调用幂等。
- 通过 `run_id + attempt + tool_call_id` 识别一次工具调用。

**RunEvent：**

- 记录执行过程中的状态变化。
- 用于构建前端时间线。
- 支持执行过程追踪。

例如，一次工具调用可以产生：

1. tool.started
2. tool.completed

ToolExecution 保存工具执行记录，RunEvent 保存对应的过程事件。

它们可以通过 Run、Attempt 和工具调用标识建立关联。

#### 16.2.5 Approval 与执行轨迹的关联

Approval 是独立的业务审批记录，不应该简单地当作 RunEvent。

例如：

1. Run 执行到高风险工具。
2. 创建 Approval。
3. Graph interrupt。
4. 产生审批等待事件。
5. 用户批准。
6. 产生审批决策事件。
7. Worker 恢复执行。

轨迹控制台需要能够关联：

- Run ID。
- Approval ID。
- 审批状态。
- 审批人。
- 审批时间。
- 对应的工具调用。
- 恢复执行事件。

这样才能完整还原人工审批前后的执行过程。

#### 16.2.6 Checkpoint 与执行轨迹的关联

Checkpoint 保存的是 LangGraph 内部执行状态。

核心定位字段：

- `thread_id`：执行线程。
- `checkpoint_id`：具体快照。
- `checkpoint_ns`：Checkpoint 命名空间。

项目中还需要结合 Run 和 Attempt 追踪对应关系。

注意：

Checkpoint 不应该被直接当作前端时间线事件，也不应该将整个 Graph State 直接暴露给前端。

轨迹控制台通常展示必要的快照元信息，而不是无条件读取和展示全部内部状态。

#### 16.2.7 多数据源关联查询的设计原则

轨迹控制台需要综合多个数据源。

查询时应重点考虑：

1. **关联键**：明确 run_id、attempt、tool_call_id、approval_id、thread_id 等。
2. **数据归属**：校验租户和 Run 的访问权限。
3. **时间顺序**：统一事件时间排序规则。
4. **分页边界**：避免大规模事件一次性加载。
5. **数据一致性**：不同数据源的更新时机可能不同，不能假设所有记录同时产生。
6. **缺失数据**：允许某些步骤没有工具调用或审批记录。
7. **查询性能**：合理使用索引，避免逐条查询造成 N+1 问题。

尤其注意：不能仅凭 RunEvent 推断业务操作已经成功。业务最终结果仍然要查询对应的业务数据库。

#### 16.2.8 本节工程原则

1. Run ID 是执行轨迹的主查询入口。
2. Attempt 是区分执行轮次的重要维度。
3. ToolExecution 和 RunEvent 职责不同。
4. Approval 是独立业务记录，通过关联键接入执行轨迹。
5. Checkpoint 是 Graph 状态持久化，不是时间线事件。
6. 业务数据库是业务事实来源。
7. 多数据源关联必须考虑租户隔离、时间顺序和分页。
8. 不要通过前端拼接数据来代替后端可靠的关联查询。

**最终理解：执行轨迹不是一张事件表，而是以 Run 为中心，将执行事件、工具调用、审批、Checkpoint 和业务事实关联起来的完整数据视图。**

### 16.3 执行轨迹 API 设计与查询性能

#### 16.3.1 API 设计原则

执行轨迹 API 应围绕 Run 组织资源，而不是把所有数据塞进一个超大接口。

建议按职责拆分：

| API                            | 职责                   |
| ------------------------------ | ---------------------- |
| GET /runs/{run_id}             | Run 基础信息和执行概览 |
| GET /runs/{run_id}/events      | 查询执行事件           |
| GET /runs/{run_id}/tools       | 查询工具调用记录       |
| GET /runs/{run_id}/approvals   | 查询审批记录           |
| GET /runs/{run_id}/checkpoints | 查询 Checkpoint 元信息 |

实际路径应服从项目现有 API 路由规范。

设计原则：

- 以 Run 为聚合入口。
- 不同资源保持独立职责。
- 支持按需加载。
- 大数据集合必须分页。
- 不向前端暴露不必要的内部状态。
- 所有关联查询必须执行权限校验。

#### 16.3.2 为什么不能返回所有轨迹数据

一次复杂 Agent Run 可能产生数千甚至数万条事件。

如果一次返回全部数据，会导致：

- 数据库查询压力增大。
- API 响应体过大。
- 网络传输耗时增加。
- 前端内存占用增加。
- React 大量节点渲染。
- 用户打开控制台时等待时间过长。

因此，轨迹 API 必须支持分页和按需查询。

#### 16.3.3 游标分页优于简单 Offset 分页

Offset 分页：

```sql
SELECT *
FROM run_events
WHERE run_id = :run_id
ORDER BY created_at, id
LIMIT 50 OFFSET 5000;
```

问题：

- Offset 越大，数据库可能需要扫描并跳过越多记录。
- 新事件持续写入时，分页结果可能发生偏移。
- 数据量大时性能可能下降。

游标分页可以使用上一页最后一条记录作为下一页查询边界。

例如：

```sql
SELECT *
FROM run_events
WHERE run_id = :run_id
  AND (
    created_at > :cursor_created_at
    OR (
      created_at = :cursor_created_at
      AND id > :cursor_id
    )
  )
ORDER BY created_at ASC, id ASC
LIMIT 50;
```

响应可以包含：

```json
{
  "items": [],
  "next_cursor": "opaque-cursor",
  "has_more": true
}
```

生产环境中可以将游标编码为不透明字符串，避免前端依赖数据库内部字段结构。

#### 16.3.4 为什么排序必须稳定

仅使用 `created_at` 排序存在问题。

多条事件可能拥有相同时间戳。

如果没有第二排序字段，数据库不保证相同时间戳记录的相对顺序稳定。

因此推荐：

```sql
ORDER BY created_at ASC, id ASC
```

其中：

- `created_at`：事件时间。
- `id`：唯一的稳定排序字段。

游标也必须包含这两个字段。

这样才能保证分页边界明确，避免重复读取或遗漏记录。

#### 16.3.5 查询性能与索引设计

轨迹查询通常具有固定条件：

```sql
WHERE run_id = ?
ORDER BY created_at, id
```

可以考虑复合索引：

```sql
CREATE INDEX idx_run_events_run_created_id
ON run_events (run_id, created_at, id);
```

如果查询需要租户过滤，也要结合实际查询计划设计索引。

优化重点：

1. 避免全表扫描。
2. 避免 N+1 查询。
3. 批量获取工具调用和审批关联数据。
4. 只查询需要的字段。
5. 使用合理的分页大小。
6. 通过 EXPLAIN ANALYZE 检查真实执行计划。

索引不能盲目增加，需要结合实际查询模式和写入成本。

#### 16.3.6 权限校验必须发生在服务端

查询轨迹时，不能只根据 `run_id` 是否存在决定是否返回数据。

必须校验：

- 当前用户身份。
- 当前租户。
- Run 所属租户。
- 当前用户对 Run 的访问权限。
- 关联资源是否属于该 Run。

尤其注意：

不能先查询其他租户的完整轨迹，再依赖前端过滤。

正确做法是在服务端查询条件和授权逻辑中落实租户隔离。

#### 16.3.7 多数据源查询的一致性

轨迹数据可能来自不同表，并且更新时间不同。

例如：

- Run 已经进入 recovering。
- RunEvent 已经记录恢复事件。
- ToolExecution 仍在执行。
- 业务退款记录尚未更新为最终状态。

因此，不能假设一次 API 查询中的所有记录都处于同一个业务时间点。

设计时应明确：

- 哪些字段是当前状态。
- 哪些数据是历史事件。
- 哪些数据可能异步更新。
- 是否需要统一事务快照。
- 前端如何处理后续刷新。

不要通过人为拼接数据制造不存在的一致性。

#### 16.3.8 本节工程原则

1. 以 Run 为查询入口，按资源职责设计 API。
2. 大规模事件必须分页。
3. 持续追加的事件流优先考虑游标分页。
4. 使用稳定排序键，例如 created_at + id。
5. 通过复合索引优化常见查询。
6. 使用批量查询避免 N+1。
7. 服务端必须完成租户和资源权限校验。
8. 明确不同数据源的更新时机和一致性边界。

**最终理解：执行轨迹 API 的重点不是一次性把所有数据返回给前端，而是在正确的权限边界内，以稳定、高效、可扩展的方式持续提供执行过程数据。**

### 16.4 前端执行轨迹时间线与交互设计

#### 16.4.1 时间线的数据来源

前端时间线不应该自行推断 Agent 的执行过程。

主要数据来源：

- RunEvent：执行过程事件。
- AgentRun：当前执行状态。
- ToolExecution：工具调用详情。
- Approval：人工审批记录。
- Checkpoint：必要的恢复快照元信息。

前端负责将这些数据组织成用户可理解的执行轨迹。

不能直接读取 LangGraph 内部 State 代替后端 API。

#### 16.4.2 时间线的基本结构

建议按照执行时间组织：

1. Run 创建。
2. Agent 开始执行。
3. Graph Node 执行。
4. 模型调用。
5. Tool 调用。
6. RAG 检索。
7. 人工审批。
8. Worker 恢复。
9. 执行完成或失败。

每个时间线节点可以包含：

| 字段       | 用途           |
| ---------- | -------------- |
| event_id   | 事件唯一标识   |
| event_type | 事件类型       |
| created_at | 事件时间       |
| status     | 事件状态       |
| title      | 前端展示标题   |
| summary    | 简要描述       |
| metadata   | 必要的扩展信息 |

前端应通过事件类型映射展示内容，而不是直接将后端内部字段原样展示给用户。

#### 16.4.3 实时事件与历史事件合并

这是时间线设计中的重点。

页面通常同时存在两种数据来源：

- 历史事件：通过 API 分页获取。
- 实时事件：通过 SSE 接收。

如果没有统一合并机制，就可能出现：

- 同一个事件重复展示。
- 历史事件和实时事件顺序不一致。
- 分页过程中遗漏事件。
- SSE 重连后重复收到事件。

建议建立统一的事件合并逻辑：

1. 使用 event_id 作为唯一去重标识。
2. 历史事件和 SSE 事件进入同一个事件集合。
3. 按稳定排序规则排列。
4. 根据分页游标管理历史数据加载边界。
5. SSE 重连后允许重复事件到达，但不能重复展示。

伪代码：

```typescript
function mergeEvents(
  current: RunEvent[],
  incoming: RunEvent[],
): RunEvent[] {
  const eventMap = new Map(
    current.map(event => [event.id, event]),
  );

  for (const event of incoming) {
    eventMap.set(event.id, event);
  }

  return [...eventMap.values()].sort(
    (a, b) =>
      a.created_at.localeCompare(b.created_at) ||
      a.id.localeCompare(b.id),
  );
}
```

注意：这里的排序字段必须与后端游标分页的排序规则一致。

#### 16.4.4 事件状态与 Run 状态分离

时间线事件状态与 Run 当前状态不是同一个概念。

例如：

- Run 当前状态：recovering。
- 历史事件：tool.failed。
- 最新事件：run.recovering。

前端应该分别维护：

**Run 当前状态**

用于展示整个执行实例当前处于什么阶段。

**Event 历史记录**

用于展示过去发生了哪些事情。

不能简单使用最新一条事件覆盖 Run 状态，也不能通过事件数量推断 Run 是否完成。

#### 16.4.5 详情按需加载

工具调用和模型调用可能包含大量数据。

例如：

- 工具输入参数。
- 工具输出结果。
- 模型请求元信息。
- 错误堆栈。
- RAG 检索结果。

如果页面初始化时全部加载，会造成不必要的网络请求和前端内存开销。

推荐：

1. 默认展示简要信息。
2. 用户展开节点时再请求详细信息。
3. 对已加载详情进行合理缓存。
4. 收起详情时不必立即销毁缓存。
5. 敏感数据必须由服务端进行权限校验和脱敏。

前端隐藏敏感字段不等于数据安全。

#### 16.4.6 大规模时间线的性能优化

当 RunEvent 数量达到数千甚至数万时，需要考虑：

- 游标分页。
- 虚拟列表。
- 按需加载详情。
- 事件合并去重。
- 避免每次事件到达都重新渲染全部节点。
- 使用稳定的 React key。
- 对不必要的派生计算进行缓存。

尤其注意：

SSE 每产生一条事件，不应该导致整个时间线所有节点重新执行复杂渲染。

#### 16.4.7 时间线异常状态处理

前端至少需要考虑：

| 场景             | 处理方式                       |
| ---------------- | ------------------------------ |
| 历史数据加载失败 | 展示错误及重试入口             |
| SSE 断开         | 展示连接状态，按可靠性策略重连 |
| 重复事件         | 根据 event_id 去重             |
| 事件乱序         | 按统一排序规则合并             |
| Run 已结束       | 停止不必要的实时订阅           |
| 详情加载失败     | 单独展示详情错误               |
| 权限不足         | 展示无权限状态，不泄露数据     |

#### 16.4.8 本节工程原则

1. 时间线数据以服务端持久化事件为准。
2. 历史事件和实时事件使用统一的数据模型。
3. 使用唯一事件 ID 去重。
4. 历史分页与 SSE 必须有明确的合并边界。
5. 事件排序规则必须与后端分页规则一致。
6. Run 当前状态与历史事件分开管理。
7. 大型详情按需加载。
8. 敏感信息必须由服务端授权和脱敏。
9. 大规模事件需要分页和虚拟列表等性能优化。

**最终理解：前端时间线不是简单地把 SSE 消息追加到数组，而是一个需要处理历史分页、实时合并、去重、排序、状态同步和性能优化的事件视图系统。**

### 16.5 执行轨迹的实时更新与 SSE 可靠性

#### 16.5.1 SSE 在执行轨迹中的作用

Agent Run 可能持续运行几十秒甚至数分钟。

如果前端只通过普通 HTTP 轮询查询状态，会产生：

- 不必要的重复请求。
- 状态更新延迟。
- 服务端额外负载。
- 用户无法及时看到执行过程。

SSE（Server-Sent Events）可以让服务端主动向浏览器推送事件。

在 Trace Console 中，SSE 主要负责：

- 推送 Run 状态变化。
- 推送 Graph 步骤事件。
- 推送工具调用事件。
- 推送审批和恢复事件。
- 推送执行完成或失败事件。

注意：

SSE 是实时传输通道，不是事件持久化系统。

#### 16.5.2 事件持久化与实时推送必须分离

正确的数据流：

1. Agent 执行产生事件。
2. 后端将事件持久化到 RunEvent。
3. 服务端通过 SSE 推送事件。
4. 前端接收并展示事件。

核心关系：

- RunEvent 负责保存事件事实。
- SSE 负责实时传输事件。
- 前端负责事件展示与合并。

不能只依赖 SSE 发送消息。

如果服务端推送成功，但客户端网络中断，客户端可能没有真正收到事件。

因此必须支持从持久化事件中补拉缺失数据。

#### 16.5.3 SSE 断线重连与事件补偿

假设：

1. 前端已经收到 event_100。
2. 网络断开。
3. 后端继续产生 event_101、event_102、event_103。
4. 前端重新连接。

如果只接收重连之后的新事件，就可能遗漏断线期间的事件。

正确做法：

1. 前端记录最后处理的事件游标。
2. SSE 重连时携带最后处理位置。
3. 服务端从持久化事件中恢复后续事件。
4. 前端继续接收实时事件。
5. 通过事件 ID 去重。

可以利用 SSE 协议的 `id` 和 `Last-Event-ID` 机制传递恢复位置。

但要注意：浏览器原生 EventSource 的重连机制不等于服务端已经实现了可靠补偿。

服务端必须真正支持根据事件 ID 查询持久化事件。

#### 16.5.4 事件至少一次投递与幂等消费

在分布式系统中，可靠事件传输通常需要接受重复投递的可能性。

例如：

- 服务端发送 event_101。
- 客户端已经处理。
- 网络在确认信息返回前断开。
- 重连后服务端再次发送 event_101。

因此前端不能假设每个事件只到达一次。

推荐使用事件唯一 ID 去重：

```typescript
function appendEvent(
  events: RunEvent[],
  incoming: RunEvent,
): RunEvent[] {
  if (events.some(event => event.id === incoming.id)) {
    return events;
  }

  return [...events, incoming];
}
```

生产环境应使用 Map 或 Set 等结构优化查重效率。

核心原则：

**传输允许重复，消费必须幂等。**

#### 16.5.5 历史补拉与实时订阅的初始化竞态

这是 SSE 可靠性中非常容易遗漏的问题。

错误流程：

1. 先请求历史事件。
2. 等待历史请求完成。
3. 再建立 SSE 连接。

问题：

历史请求与 SSE 建立之间可能产生新事件，导致遗漏。

更可靠的流程：

1. 建立实时订阅。
2. 确定订阅起点或事件游标。
3. 从持久化事件中补拉历史缺口。
4. 将历史事件与实时事件统一合并。
5. 根据事件 ID 去重。
6. 按稳定排序规则展示。

需要注意：

建立 SSE 连接和确定补拉游标必须有明确的服务端协议，不能只靠前端猜测时间戳。

#### 16.5.6 SSE 连接的资源生命周期

SSE 连接属于需要主动释放的资源。

React 页面中需要考虑：

- 组件挂载时建立连接。
- Run ID 变化时关闭旧连接并建立新连接。
- 组件卸载时关闭连接。
- Run 进入终态时停止不必要的订阅。
- 网络断开时按策略重连。
- 页面切换时避免重复建立连接。

例如：

```typescript
useEffect(() => {
  const source = new EventSource(url);

  source.onmessage = handleMessage;

  return () => {
    source.close();
  };
}, [runId]);
```

重点不是 EventSource API 本身，而是确保连接的创建与释放具有明确的生命周期。

#### 16.5.7 重连退避策略

网络故障时不能无限高频重连。

推荐采用指数退避：

[
delay_n = \min(base \times 2^n,\ maxDelay)
]

例如：

- 第一次：1 秒。
- 第二次：2 秒。
- 第三次：4 秒。
- 第四次：8 秒。
- 达到最大延迟后不再继续增长。

实际生产环境可以加入随机抖动（Jitter），避免大量客户端同时重连造成流量尖峰。

成功恢复连接后，应根据策略重置退避计数。

#### 16.5.8 终态与连接收敛

Run 进入以下终态时：

- completed
- failed
- cancelled

前端应停止不必要的实时订阅。

但不能简单地认为收到终态事件就意味着所有历史事件都已经加载完成。

仍需考虑：

- 最终事件是否完整。
- 是否存在未补拉的历史事件。
- 是否需要执行一次最终历史同步。
- 是否需要刷新 Run 概览。

完成最终同步后，再释放相关连接资源。

#### 16.5.9 本节工程原则

1. RunEvent 负责持久化，SSE 负责实时传输。
2. SSE 断线必须能够从持久化事件中补拉。
3. 事件消费必须幂等，不能依赖恰好一次投递。
4. 使用事件 ID 和游标管理恢复位置。
5. 历史补拉与实时订阅必须处理初始化竞态。
6. 使用指数退避和随机抖动控制重连压力。
7. React 组件必须正确管理 EventSource 生命周期。
8. Run 进入终态后应完成必要同步并释放连接。

**最终理解：SSE 只解决实时传输，真正的可靠性来自事件持久化、游标补偿、幂等消费和完整的连接生命周期管理。**

### 16.6 执行轨迹的安全、脱敏与权限控制

#### 16.6.1 为什么执行轨迹是敏感数据

Trace Console 展示的不只是执行状态，还可能包含：

- 用户输入。
- 模型 Prompt。
- 模型原始输出。
- Tool 输入参数。
- Tool 输出结果。
- 订单、退款、换货信息。
- RAG 检索内容。
- 异常堆栈。
- Checkpoint 元信息。

这些数据可能包含：

- 手机号、姓名、地址等个人信息。
- API Key、Token 等凭证。
- 内部系统提示词。
- 企业业务数据。
- 未公开的业务决策信息。

因此，执行轨迹不能被当作普通日志直接开放给所有用户。

#### 16.6.2 后端脱敏优先于前端隐藏

错误做法：

```typescript
// 后端返回完整敏感数据
// 前端仅通过 CSS 隐藏
<div style={{ display: "none" }}>
  {phone}
</div>
```

问题：

敏感数据已经通过网络返回浏览器，用户仍然可以通过开发者工具、网络请求或 JavaScript 获取。

正确做法：

1. 后端识别敏感字段。
2. 根据访问权限判断是否允许展示。
3. 在服务端执行脱敏或字段裁剪。
4. 只向前端返回允许访问的数据。

例如：

```json
{
  "phone": "138****1234",
  "refund_amount": 30,
  "customer_address": "[REDACTED]"
}
```

注意：脱敏规则应根据字段类型和业务要求制定，不能只依赖固定字符串替换。

#### 16.6.3 不同资源需要独立权限控制

用户拥有 Run 查看权限，不代表自动拥有全部关联资源的访问权限。

例如：

| 资源             | 可能需要的权限        |
| ---------------- | --------------------- |
| Run 概览         | agent:run:read        |
| 执行事件         | agent:trace:read      |
| 工具输入输出     | agent:tool:detail     |
| 模型原始输入输出 | agent:model:detail    |
| 审批记录         | agent:approval:read   |
| Checkpoint 详情  | agent:checkpoint:read |
| 审计记录         | agent:audit:read      |

以上是权限设计示例，实际权限名称应服从项目现有 RBAC 体系。

尤其需要区分：

- 查看执行状态。
- 查看工具参数。
- 查看模型原始内容。
- 执行恢复、重试、取消等控制操作。

查看权限和操作权限不能混为一谈。

#### 16.6.4 多租户隔离必须在服务端落实

多租户系统不能只依赖 UUID 不可猜测性。

错误做法：

```python
run = await session.get(AgentRun, run_id)

if run:
    return run
```

问题：

没有验证当前用户是否属于 Run 所属租户。

正确设计需要校验：

1. 当前用户身份。
2. 当前用户所属租户。
3. Run 所属租户。
4. 用户是否有对应资源权限。
5. 关联资源是否属于当前 Run。

查询时应尽可能将租户条件直接放入数据库查询中。

例如：

```sql
SELECT *
FROM agent_runs
WHERE id = :run_id
  AND tenant_id = :tenant_id;
```

关联查询也必须保持租户约束，不能先查询其他租户数据，再交给前端过滤。

#### 16.6.5 模型输入输出与异常信息的特殊风险

模型输入输出和异常堆栈尤其容易泄露内部信息。

例如：

- 系统 Prompt。
- 用户隐私数据。
- 内部 API 地址。
- 数据库连接信息。
- Token。
- 内部服务调用参数。

因此应遵循：

1. 默认不向普通用户展示完整原始内容。
2. 高敏感字段进行服务端脱敏。
3. 原始内容访问需要额外权限。
4. 错误响应避免返回内部堆栈。
5. 凭证不能写入普通执行事件。
6. 生产环境限制敏感内容的日志保留和访问范围。

#### 16.6.6 审计记录与执行事件分离

RunEvent 主要记录 Agent 执行过程。

审计记录主要记录谁在什么时候进行了什么操作。

例如：

| 维度     | RunEvent         | Audit Log          |
| -------- | ---------------- | ------------------ |
| 关注点   | Agent 执行过程   | 人员和系统操作     |
| 主要主体 | Run、Graph、Tool | 操作者、服务账号   |
| 典型事件 | tool.started     | 用户批准退款       |
| 用途     | 执行追踪         | 安全审计和责任追溯 |

审批操作、查看敏感信息、执行重试、取消 Run 等操作，可以根据审计要求产生独立审计记录。

审计记录应具备：

- 操作者身份。
- 操作时间。
- 操作类型。
- 目标资源。
- 操作结果。
- 必要的关联 ID。

审计记录不能允许普通用户随意修改或删除。

#### 16.6.7 敏感数据的保留与清理

执行轨迹可能长期积累大量敏感数据。

需要明确：

- 不同事件的保留期限。
- 原始模型输入输出的保留期限。
- 敏感字段是否需要加密。
- 审计数据的保留要求。
- 数据删除与归档策略。
- 备份数据的清理周期。

不能简单地因为事件属于历史数据，就认为可以永久保存。

同时，清理策略必须避免破坏正在执行、等待审批或需要恢复的 Run 所依赖的数据。

#### 16.6.8 本节工程原则

1. 执行轨迹属于敏感数据，必须实施访问控制。
2. 脱敏必须优先在服务端完成。
3. Run 查看权限不等于所有关联资源的查看权限。
4. 查看权限与执行控制权限必须分离。
5. 多租户隔离必须落实到服务端查询和关联查询。
6. 模型输入输出和异常堆栈需要特殊保护。
7. 审计记录与执行事件保持职责分离。
8. 敏感数据必须具备明确的保留、归档和清理策略。

**最终理解：Trace Console 不只是一个调试页面，它也是企业内部敏感数据的访问入口，因此必须同时具备租户隔离、细粒度授权、服务端脱敏和审计能力。**16.7 执行轨迹的故障诊断与性能分析

#### 16.7.1 Trace 是故障诊断的事实依据

Run 最终状态只能说明执行结果，不能解释问题发生在哪里。

例如：

- Run Failed：只能知道执行失败。
- 某个 ToolExecution Failed：可以定位具体工具调用。
- 某段 RunEvent 长时间没有后续事件：可能存在等待、阻塞或 Worker 异常。
- Checkpoint 恢复后继续执行：可以分析恢复前后的执行过程。

Trace Console 应当将 RunEvent、ToolExecution、模型调用记录、Checkpoint 和 Approval 等数据关联起来，形成完整的诊断视图。

#### 16.7.2 将 Run 总耗时拆分为不同阶段

不能简单地把 Run 总耗时全部归因于模型调用。

需要区分：

| 耗时类型     | 典型原因                                |
| ------------ | --------------------------------------- |
| 模型调用耗时 | 模型服务响应、Token 数量、模型排队      |
| 工具执行耗时 | 外部 API、数据库、业务逻辑              |
| 队列等待耗时 | Worker 资源不足、任务积压               |
| 步骤间等待   | 审批等待、调度等待、异步依赖            |
| 恢复等待     | Worker 崩溃、租约过期检测、恢复任务调度 |

例如：

Run 总耗时 18 秒：

- 模型调用：2 秒
- 工具执行：3 秒
- 步骤间等待：13 秒

此时优化模型推理速度并不能解决主要问题，应优先调查等待阶段。

#### 16.7.3 利用时间线定位异常步骤

诊断过程：

1. 找到 Run 的整体执行区间。
2. 按 Attempt 查看执行轮次。
3. 定位耗时异常的步骤。
4. 关联对应的模型调用或 ToolExecution。
5. 查看错误、重试、等待及恢复记录。
6. 判断问题属于模型、工具、调度还是业务流程。

注意：

- 时间线中的事件顺序不一定代表完整的因果关系。
- 异步任务需要结合关联 ID 和执行阶段分析。
- Worker 接管可能产生等待，但不代表 Checkpoint 一定损坏。
- 重复事件不能直接认定为重复执行，应结合事件 ID 和执行记录判断。

#### 16.7.4 使用分位数分析性能

平均耗时容易掩盖长尾请求。

常用指标：

| 指标    | 含义                   |
| ------- | ---------------------- |
| p50     | 50% 请求耗时不超过该值 |
| p95     | 95% 请求耗时不超过该值 |
| p99     | 99% 请求耗时不超过该值 |
| Average | 所有请求的平均耗时     |

例如：

- p50 = 300ms
- p95 = 2s
- p99 = 8s

说明大多数请求较快，但仍有少量请求存在明显的长尾延迟。

因此，性能分析不能只看平均值，也不能只看 p50。

#### 16.7.5 区分错误类型与故障原因

应当对错误进行分类：

- 模型服务错误：超时、限流、服务不可用。
- 工具执行错误：外部 API 失败、业务校验失败。
- 调度错误：队列积压、Worker 不可用。
- 恢复错误：Checkpoint 不匹配、恢复任务竞争、租约失效。
- 权限错误：租户隔离、资源授权失败。
- 数据错误：业务记录不存在、状态不一致。

错误分类应当保留原始错误上下文，同时提供统一的错误类型，方便统计与排查。

#### 16.7.6 性能优化必须基于证据

常见错误优化方式：

- 模型调用慢就盲目更换模型。
- 工具调用慢就盲目并行执行。
- 请求失败就无条件重试。
- Worker 等待就盲目增加并发。
- Trace 数据太多就删除诊断事件。

正确流程：

1. 通过 Trace 确认瓶颈。
2. 分析具体耗时阶段。
3. 判断瓶颈属于计算、网络、数据库还是调度。
4. 评估并发、重试、缓存等优化是否会影响业务正确性。
5. 通过优化前后的 p50、p95、p99 和错误率验证效果。

#### 16.7.7 敏感数据与诊断信息的平衡

Trace 需要足够的信息用于排查问题，但不能因此无限制暴露业务数据。

建议：

- 保留错误类型、错误码、执行阶段和关联 ID。
- 对模型输入输出、工具参数和业务字段进行脱敏。
- 不在普通日志中输出 API Key、系统 Prompt 和个人敏感信息。
- 通过权限控制限制详细诊断信息的访问。
- 保留必要的审计记录，避免诊断数据被随意修改。

**核心原则：Trace 的价值不仅是记录发生了什么，更是帮助我们判断为什么发生，以及应该在哪里优化。**

### 16.8 执行轨迹控制台的端到端验收

#### 16.8.1 验收目标

Trace Console 的验收不只是检查页面是否正常渲染，而是验证整个执行轨迹链路：

- Run 执行过程能够完整记录。
- RunEvent 能够正确持久化和查询。
- ToolExecution、Approval、Checkpoint 能够正确关联。
- 历史 API 与 SSE 实时事件能够正确合并。
- 前端能够正确展示状态、顺序和异常。
- 多租户权限与敏感数据保护有效。

#### 16.8.2 事件完整性验收

需要验证：

1. Run 创建后产生正确的生命周期事件。
2. Agent 步骤执行后产生对应事件。
3. 模型调用和工具调用能够关联到正确的 Run。
4. 工具失败能够记录失败信息。
5. 审批等待、批准、拒绝能够产生正确的过程记录。
6. Run 终态事件能够正确持久化。

关键原则：

**业务执行成功不代表 Trace 一定完整。**

必须独立验证事件是否真实产生、持久化并能够查询。

#### 16.8.3 历史 API 与 SSE 一致性验收

历史查询和实时订阅可能出现：

- 重复事件。
- 事件乱序。
- 初始化期间事件遗漏。
- SSE 断线后的事件缺口。
- 重连后重复投递。

验收重点：

- 使用稳定的 event_id 去重。
- 按协议规定的稳定顺序展示。
- 断线后能够从有效游标恢复。
- 历史补拉与实时事件合并后不遗漏。
- Run 终态后能够完成最终同步。

不能只验证 SSE 收到消息，还需要对比最终展示结果与持久化事件集合。

#### 16.8.4 关联数据一致性验收

重点检查：

| 数据          | 验收内容                          |
| ------------- | --------------------------------- |
| AgentRun      | 状态、开始时间、结束时间          |
| RunEvent      | 事件类型、顺序、关联 ID           |
| ToolExecution | 工具名称、执行状态、调用关联      |
| Approval      | 审批状态、审批人与对应 Run        |
| Checkpoint    | Thread、Checkpoint 与执行轮次关联 |

不要求不同数据源在每一瞬间完全同步，但必须定义最终一致性预期，不能出现永久缺失或错误关联。

#### 16.8.5 故障场景验收

至少覆盖：

- Run 正常成功。
- Run 执行失败。
- 模型调用超时。
- 工具调用失败。
- 人工审批等待与处理。
- Worker 崩溃及恢复接管。
- SSE 断线与重连。
- 重复事件与乱序事件。
- 未授权访问其他租户 Run。
- 敏感信息脱敏。

验收应验证异常情况下的真实数据和最终展示，而不只是模拟前端状态。

#### 16.8.6 权限与安全验收

安全验收必须在服务端完成。

重点测试：

- 修改 run_id 无法越权访问其他租户数据。
- 直接请求详情 API 也必须经过授权。
- 工具参数和模型输入输出遵守脱敏规则。
- Checkpoint 和审计信息不能因为拥有普通 Run 查看权限就自动开放。
- 重试、恢复、取消等控制操作必须单独授权。

前端隐藏按钮不构成权限保护。

#### 16.8.7 前后端端到端验收

推荐分为四个层次：

1. **后端集成测试**：验证真实执行、事件持久化、关联查询和权限。
2. **SSE 测试**：验证实时推送、断线恢复、重复投递和终态处理。
3. **前端测试**：验证时间线渲染、事件合并、状态更新和异常展示。
4. **端到端测试**：从真实创建 Run 开始，验证执行结果与完整轨迹。

验收报告应包含：

- 新增和修改文件清单。
- 覆盖的业务场景。
- 测试数量与通过情况。
- 后端全量测试结果。
- 前端测试、类型检查和构建结果。
- 未解决问题及风险。
- 是否允许提交和推送。

#### 16.8.8 最终验收原则

Trace Console 的最终验收应当满足：

**真实执行、完整事件、正确关联、可靠实时更新、权限隔离、可诊断、可回归。**

页面展示正常只是基础，整个执行链路的数据正确性才是最终验收标准。