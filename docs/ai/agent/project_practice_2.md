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

进一步建议扩展为：

```python
{
    "case_id": "rag-001",
    "query": "商品签收后超过7天还能退货吗？",
    "tenant_id": "tenant-a",
    "expected_document_ids": ["doc-001"],
    "expected_chunk_ids": ["chunk-001"],
    "reference_answer": "需要根据具体商品类别和售后政策判断。",
    "expected_citations": ["chunk-001"],
    "should_answer": True,
    "expected_abstention": False,
    "category": "return_policy",
    "difficulty": "medium"
}
```

评估集应该覆盖：

- 退款条件。
- 退货时效。
- 物流赔偿。
- 商品保修。
- 特殊订单处理。
- 多轮上下文问题。
- 不存在政策依据的问题。
- 多个知识片段共同支持的问题。
- 不同租户的相似问题。

评估集设计原则：

1. 固定数据集，避免每次评测的问题不同。
2. 预期答案需要经过人工审核。
3. 相关 Chunk 应有明确标注。
4. 包含有证据和无证据两类问题。
5. 包含不同难度和业务类型。
6. 评估集需要版本管理。

注意：评估集中的 `expected_chunk_ids` 是人工标注的参考依据，不代表运行时只能返回这些 Chunk。只要其他 Chunk 能够提供有效证据，也可能是合理结果。

#### 13.10.2 检索命中率与召回率

常见指标：

**Precision@K（准确率）**

Top-K 结果中，相关结果占多少。

[
Precision@K =
\frac{TopK中的相关结果数}{K}
]

**Recall@K（召回率）**

所有相关结果中，有多少被 Top-K 找到。

[
Recall@K =
\frac{TopK中的相关结果数}{全部相关结果数}
]

**MRR（Mean Reciprocal Rank）**

衡量第一个相关结果出现的位置。

[
MRR = \frac{1}{N}\sum_{i=1}^{N}\frac{1}{rank_i}
]

第一个相关结果越靠前，MRR 越高。

**NDCG@K**

考虑结果相关性等级和排序位置，衡量整体排序质量。

[
DCG@K =
\sum_{i=1}^{K}
\frac{2^{rel_i}-1}{\log_2(i+1)}
]

[
NDCG@K = \frac{DCG@K}{IDCG@K}
]

其中：

- `rel_i`：第 i 个结果的相关性等级。
- `IDCG`：理想排序下的 DCG。

注意：

召回、排序和最终回答质量是不同层次，不能只用一个指标代替全部评估。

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

[
RRF(d)=\sum_{r\in R}\frac{1}{k+rank_r(d)}
]

其中：

- (d)：候选文档。
- (R)：不同检索结果列表。
- (rank_r(d))：文档在某个检索列表中的排名。
- (k)：平滑常数。

RRF 的优势：

- 不需要不同检索方式的原始分数具有相同量纲。
- 可以融合 BM25 和向量检索。
- 通过排名综合判断候选结果。

注意：RRF 融合的是排名，不是简单相加原始相似度分数。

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

```text
Query
  ↓
BM25 + Vector Search
  ↓
RRF
  ↓
Top-N
  ↓
Reranker
  ↓
Top-K
```

Reranker 通常计算成本更高，因此先召回，再重排序。

- Top-N：初始召回候选数量。
- Top-K：最终返回的排序结果数量。

#### 13.10.7 Query 改写与查询优化

用户问题不一定适合直接检索。

Query 改写可以：

- 补充对话上下文。
- 消除指代不清。
- 提取关键业务术语。
- 将复杂问题拆分为多个子问题。
- 生成适合关键词和向量检索的查询表达。

例如：

原问题：

「那超过这个时间呢？」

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

- Precision@K。
- Recall@K。
- MRR / NDCG。
- 查询延迟（毫秒）。
- Embedding 调用成本。
- Reranker 调用成本。
- 最终回答引用正确率。

必须在相同评估集、相同权限条件下比较。

优化目标不是单纯提高召回率，而是在准确性、延迟和成本之间取得合理平衡。

#### 13.10.9 RAG 生成质量评测

检索效果好，不代表最终回答一定正确。

RAG 包含两个主要阶段：

1. Retrieval：找到相关知识。
2. Generation：根据检索证据生成回答。

因此需要单独评估生成质量。

**1. Faithfulness（忠实度）**

判断回答是否能够被检索证据支持。

例如：

检索证据：

「商品签收后 7 天内可以申请退货。」

模型回答：

「商品签收后 30 天内都可以申请退货。」

虽然回答看起来合理，但超出了证据范围，Faithfulness 较低。

**2. Answer Relevance（回答相关性）**

判断回答是否真正回应了用户的问题。

例如：

用户问：「退货需要在几天内申请？」

模型回答了一大段退款到账时间的说明。

即使内容本身正确，也没有解决用户的问题。

**3. Answer Correctness（答案正确性）**

将生成答案与经过人工审核的参考答案或业务事实进行比较。

需要关注：

- 关键事实是否正确。
- 业务条件是否完整。
- 是否存在错误结论。
- 是否遗漏关键限制条件。

注意：参考答案不一定只有一种自然语言表达，不能只依赖字符串完全匹配。

**4. 三种指标的区别**

| 指标               | 关注点                 |
| ------------------ | ---------------------- |
| Faithfulness       | 是否有证据支持         |
| Answer Relevance   | 是否回答了问题         |
| Answer Correctness | 事实和业务结论是否正确 |

不能将三者混为一谈。

例如：

一个回答可能与问题高度相关，但没有证据支持；也可能忠于检索证据，但检索到的知识本身已经过期。

因此还需要结合知识版本和业务事实进行判断。

#### 13.10.10 Citation 质量与拒答评测

RAG 不仅需要生成正确答案，还必须保证引用真实、有效。

**1. Citation Precision（引用准确性）**

模型给出的引用中，有多少真正支持对应的回答结论。

**2. Citation Recall（引用覆盖率）**

回答所需的关键证据中，有多少被正确引用。

这两个指标分别关注：

- 有没有引用错误的证据。
- 有没有遗漏必要证据。

**3. Citation Grounding（引用真实性）**

需要检查：

- Citation ID 是否真实存在。
- Chunk 是否属于当前检索结果。
- Document 和 DocumentVersion 是否关联正确。
- 页码和原文是否匹配。
- 引用内容是否真正支持对应结论。
- 引用是否属于当前用户有权访问的知识范围。

不能只验证回答中存在引用编号。

**4. Abstention Accuracy（拒答准确性）**

当知识库没有足够证据时，Agent 应该明确表示无法确认，而不是编造政策。

需要测试两类场景：

| 场景         | 预期行为                     |
| ------------ | ---------------------------- |
| 有可靠证据   | 正常回答并提供引用           |
| 没有可靠证据 | 明确说明无法确认，不编造答案 |

还需要防止错误拒答：

如果知识库中存在足够证据，Agent 不应该无理由拒绝回答。

可以进一步区分：

- Unsupported Answer：无证据却回答。
- Correct Abstention：无证据时正确拒答。
- False Abstention：有证据却错误拒答。

注意：拒答不等于简单返回「不知道」，而是应该给出清晰、诚实的解释。

#### 13.10.11 评测结果分析与错误归因

只看一个综合分数无法指导优化。

应该将问题定位到具体环节。

| 问题表现               | 可能原因                     | 优化方向                   |
| ---------------------- | ---------------------------- | -------------------------- |
| 检索不到相关知识       | Chunk、Embedding、Query 问题 | 优化切片、Embedding、Query |
| 检索到无关知识         | 排序或过滤问题               | 优化 BM25、RRF、Reranker   |
| 正确证据没有进入 Top-K | 召回能力不足                 | 调整候选数量和检索策略     |
| 证据正确但回答错误     | Prompt 或生成问题            | 优化 Prompt、模型和上下文  |
| 回答正确但引用错误     | Citation 关联问题            | 强化引用绑定和校验         |
| 无证据仍然回答         | 拒答策略不足                 | 增加证据阈值和拒答约束     |
| 有证据却错误拒答       | 证据判断过于严格             | 调整证据判定策略           |
| 检索到其他租户知识     | 权限过滤缺陷                 | 修复服务端权限边界         |

建议为每条失败用例保存：

- `case_id`
- 原始 Query
- 检索结果
- 证据及其来源
- 最终回答
- Citation
- 评测结果
- 错误类型
- 失败原因
- 优化方案

这样可以从评测失败直接定位到需要修改的工程环节。

**特别注意：不能把所有 RAG 失败都归因于模型。很多问题实际上发生在文档解析、切片、权限过滤和引用关联阶段。**

#### 13.10.12 评测数据版本与实验可复现性

RAG 评测需要保证不同实验之间具有可比性。

同一个 Query，在不同 Embedding 模型、Prompt 和检索参数下，可能产生不同结果。

因此每次评测应记录实验配置。

建议保存：

| 配置              | 记录内容             |
| ----------------- | -------------------- |
| Dataset Version   | 评测集版本           |
| Knowledge Version | 知识文档及索引版本   |
| Embedding Model   | Embedding 模型及版本 |
| Retriever Config  | 检索方式及参数       |
| Reranker Version  | Reranker 模型版本    |
| Prompt Version    | Prompt 版本          |
| Generator Model   | 生成模型及版本       |
| Top-K             | 检索数量             |
| Tenant Scope      | 测试租户和权限范围   |
| Evaluator Version | 评测程序版本         |

实验记录示例：

```python
{
    "experiment_id": "rag-exp-001",
    "dataset_version": "v1",
    "embedding_model": "embedding-v2",
    "retriever": "hybrid",
    "reranker": "reranker-v1",
    "generator_model": "llm-v1",
    "prompt_version": "prompt-v3",
    "top_k": 5,
    "metrics": {
        "recall_at_5": 0.92,
        "precision_at_5": 0.80,
        "mrr": 0.86,
        "faithfulness": 0.91
    }
}
```

以上数值仅为格式示例，不代表项目实际评测结果。

实验必须满足：

1. 使用相同评估集比较方案。
2. 记录每次实验的配置。
3. 固定知识库版本和权限条件。
4. 保存原始评测结果。
5. 能够追溯失败用例。
6. 重要配置变化必须重新评测。

对于使用 LLM 作为评审的指标，还需要记录评审模型、Prompt 和版本，并通过人工抽样检查评审偏差。

**注意：LLM Judge 可以辅助评估，但不能替代所有确定性校验和人工审核。**

#### 13.10.13 本节核心总结

RAG 评测体系需要覆盖三个层次：

**第一层：检索质量**

- Precision@K
- Recall@K
- MRR
- NDCG
- 检索延迟

**第二层：生成质量**

- Faithfulness
- Answer Relevance
- Answer Correctness
- Citation Precision
- Citation Recall
- Abstention Accuracy

**第三层：工程质量**

- 权限隔离。
- 版本可追踪。
- 实验可复现。
- 失败用例可定位。
- 调用成本可统计。
- 回归测试可持续运行。

完整优化流程：

```text
固定评估集
    ↓
建立 Baseline
    ↓
执行检索
    ↓
评估检索质量
    ↓
执行答案生成
    ↓
评估生成质量
    ↓
检查 Citation 和拒答
    ↓
错误归因
    ↓
调整检索、Prompt 或模型
    ↓
重新评测
    ↓
记录实验结果
```

最终原则：

**RAG 优化不是让模型回答得更流畅，而是让系统检索得更准确、回答有证据、引用可追溯、失败可定位、结果可复现。**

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

还需要验证：

- Query 改写不能绕过租户过滤。
- BM25 和向量检索都执行相同权限约束。
- Reranker 不会接收越权候选数据。
- 缓存不能跨租户泄漏结果。
- 评测数据集不能混用不同租户的受保护知识。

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
- 引用来源能够支持对应回答结论。

核心：引用必须能够从最终回答追溯到真实知识来源。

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

使用固定售后问答评估集进行完整验收。

**1. 检索效果**

至少记录：

- Recall@K
- Precision@K
- MRR
- NDCG

**2. 生成效果**

至少记录：

- Faithfulness
- Answer Relevance
- Answer Correctness

**3. 引用与拒答效果**

至少记录：

- Citation Precision
- Citation Recall
- Citation Grounding
- 无证据问题的拒答准确性
- 有证据问题的错误拒答率

**4. 工程效果**

至少记录：

- 查询延迟。
- Embedding 成本。
- Reranker 成本。
- LLM 生成成本。
- 评测执行成功率。
- 失败用例数量。
- 权限隔离测试结果。

**5. 实验对比**

对比：

- 纯向量检索。
- BM25。
- 混合检索。
- 混合检索 + RRF。
- 混合检索 + RRF + Reranker。
- 加入 Query 改写后的方案。

每次实验必须使用相同评估集和权限条件。

**6. 评测回归**

优化完成后，必须重新执行固定评估集。

需要验证：

- 新方案的检索质量是否改善。
- 生成质量是否退化。
- Citation 是否出现错误。
- 拒答能力是否退化。
- 权限隔离是否仍然有效。
- 延迟和调用成本是否超出预算。

不能因为 Recall@K 提高，就直接认定新方案整体更好。

例如，检索召回率提高，但错误 Chunk 也增加，最终可能导致回答忠实度下降。

因此应该同时比较质量、成本和安全指标。

**最终验收必须保存：**

- 评估集版本。
- 实验配置。
- 原始评测结果。
- 指标汇总。
- 失败用例。
- 错误归因。
- 优化前后对比。
- 测试执行记录。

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
15. 能够评估生成质量和答案忠实度。
16. 能够验证 Citation 真实性和拒答能力。
17. 评测结果能够定位失败用例和错误类型。
18. 实验配置和评测结果能够版本化追踪。
19. 检索优化后能够执行完整回归评测。
20. 能够比较质量、延迟、成本和安全性。

最终原则：

**RAG 不只是一个向量搜索功能，而是一套包含知识管理、检索、权限、Agent 集成、引用、生成质量评测和持续优化的完整企业级系统。**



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

## 18. 多 Agent 协作与 MCP 扩展

### 18.1 多 Agent 协作架构设计

#### 18.1.1 为什么需要多 Agent

单 Agent 在业务简单时足够使用，但随着业务能力增加，会逐渐出现几个问题：

- **职责膨胀**：一个 Agent 同时处理订单、退款、物流、知识检索等任务。
- **上下文膨胀**：所有业务规则、工具描述和执行结果都进入同一上下文。
- **决策复杂**：不同业务任务之间的执行逻辑相互干扰。
- **维护困难**：修改一个业务能力可能影响其他任务。

多 Agent 的核心目标不是增加 Agent 数量，而是按照业务职责拆分能力，降低单个 Agent 的复杂度。

#### 18.1.2 Supervisor 模式

常见的多 Agent 架构是 Supervisor（协调者）模式。

Supervisor 负责：

1. 理解用户的整体目标。
2. 判断需要哪些专业 Agent。
3. 将整体任务拆分成子任务。
4. 决定子任务的执行顺序或并行关系。
5. 接收子 Agent 的执行结果。
6. 汇总结果并决定下一步动作。

专业 Agent 负责具体领域任务，例如：

- Order Agent：订单查询与订单状态分析。
- Refund Agent：退款资格判断与退款流程处理。
- Logistics Agent：物流状态查询与异常分析。
- Knowledge Agent：售后知识检索与政策解释。

Supervisor 不应该代替所有专业 Agent 执行业务逻辑。

#### 18.1.3 Agent 之间如何协作

推荐通过明确的任务输入和输出进行协作，而不是共享彼此的内部上下文。

例如：

```
用户：我的订单一直没有收到，能退款吗？
                 |
                 v
          Supervisor Agent
                 |
          	拆分业务任务
           /          \
          v            v
     Order Agent   Logistics Agent
          |            |
          v            v
      订单信息       物流信息
           \          /
            v        v
          	Supervisor
                 |
          	判断退款条件
                 |
                 v
           	Refund Agent
                 |
                 v
          	返回处理结果
```

每个 Agent 应该拥有明确的：

- 输入 Schema
- 输出 Schema
- 职责范围
- 可调用工具
- 错误语义
- 超时与重试策略

#### 18.1.4 多 Agent 不等于多个独立聊天机器人

Agent 之间应该传递结构化任务结果，而不是简单地把一个 Agent 的自然语言回答完整复制给另一个 Agent。

例如：

```
class AgentTaskResult:
    status: str
    data: dict
    error_code: str | None
    retryable: bool
```

实际项目中应使用 Pydantic 等方式定义严格的数据 Schema。

这样可以避免下游 Agent 依赖不稳定的自然语言输出。

#### 18.1.5 子 Agent 的故障隔离

多 Agent 系统必须考虑局部失败。

例如：

- Order Agent 超时。
- Logistics Agent 正常返回。
- Knowledge Agent 正常返回。

Supervisor 不应该因为一个子 Agent 失败，就丢弃所有已经完成的结果。

需要根据任务依赖关系决定：

- 是否重试。
- 是否允许降级。
- 是否跳过非关键任务。
- 是否终止整个工作流。
- 是否转人工处理。

尤其要注意：**重试不等于可以重复执行副作用操作。**

对于退款、创建工单等写操作，必须结合幂等键、业务状态检查和事务边界设计。

#### 18.1.6 多 Agent 的状态管理

多 Agent 协作时，需要明确区分三类状态：

| 状态           | 示例                                  |
| -------------- | ------------------------------------- |
| 全局任务状态   | 整体任务是否完成                      |
| 子任务状态     | Order Agent 是否执行成功              |
| Agent 内部状态 | 某个 Agent 当前推理或工具调用的上下文 |

不要把所有状态都塞进一个无边界的共享对象。

推荐由工作流协调层管理全局任务状态，子 Agent 通过明确的输入输出协议参与执行。

#### 18.1.7 核心设计原则

1. **职责单一**：每个 Agent 聚焦明确的业务领域。
2. **显式协作**：通过结构化输入输出传递任务。
3. **协调集中**：由 Supervisor 统一控制任务编排。
4. **故障隔离**：子 Agent 失败不应无条件拖垮整个工作流。
5. **权限独立**：每个 Agent 只能使用自己被授权的工具。
6. **状态可追踪**：每个子任务都应有可关联的执行记录。
7. **副作用可控**：写操作必须考虑幂等、事务和重试安全。

**本节结论：**

多 Agent 的本质是把复杂业务拆分成多个具有明确职责的执行单元，再通过协调层组织它们完成整体任务。它解决的是系统复杂度和职责边界问题，而不是单纯增加模型调用次数。

### 18.2 MCP 协议与 Agent 工具扩展架构

#### 18.2.1 MCP 是什么

MCP（Model Context Protocol）是一个标准化协议，用于连接 AI 应用与外部工具、数据源和上下文。

它解决的问题是：不同 AI 应用接入外部能力时，不必为每种工具单独设计一套通信协议。

MCP 不负责 Agent 整体任务编排，不替代 LangGraph、业务 Service，也不自动保证工具调用安全。

#### 18.2.2 MCP 的核心架构

典型 MCP 架构包含三个核心角色：

| 角色       | 职责                                           |
| ---------- | ---------------------------------------------- |
| MCP Host   | AI 应用宿主，管理模型交互与 MCP Client         |
| MCP Client | 与 MCP Server 建立协议连接，发送请求并接收结果 |
| MCP Server | 向外暴露 Tools、Resources、Prompts 等能力      |

一个 Host 可以管理多个 MCP Client，连接不同的 MCP Server。

```text
AI 应用（MCP Host）
        |
    MCP Client
        |
   MCP Protocol
        |
    MCP Server
        |
   外部工具 / 数据源
```

#### 18.2.3 MCP 的三类核心能力

**Tools：可调用工具**

用于执行操作，例如查询订单、查询物流、创建工单和申请退款。

**Resources：上下文资源**

用于向 AI 应用提供数据，例如售后政策、订单信息和产品说明书。

**Prompts：提示模板**

用于提供可复用的提示模板，例如售后问题分析和退款资格判断模板。

| 能力      | 核心用途     |
| --------- | ------------ |
| Tools     | 执行操作     |
| Resources | 提供数据     |
| Prompts   | 提供提示模板 |

#### 18.2.4 MCP 的通信与传输

MCP 基于 JSON-RPC 2.0 定义消息交互。

常见消息类型：

- Request：请求对方执行操作。
- Response：返回请求结果。
- Notification：通知消息，不要求对应响应。

常见传输方式：

- STDIO：适用于本地进程之间通信。
- Streamable HTTP：适用于远程 MCP Server 通信。

传输层与 MCP 协议本身是不同的概念。

#### 18.2.5 MCP 与现有业务 Service 的关系

接入 MCP 不应该推翻现有业务架构。

```text
Agent
  |
MCP Client
  |
MCP Server
  |
Tool Adapter
  |
Business Service
  |
Database
```

核心原则：

**MCP Server 负责协议适配，Business Service 负责业务规则。**

已有退款 Service 应由 MCP Server 直接适配调用，而不是重新实现一套退款逻辑。

这样可以避免业务规则重复、权限不一致和事务边界分裂。

#### 18.2.6 MCP 的安全边界

MCP 只解决标准化通信，不意味着调用天然安全。

需要考虑：

1. 身份认证。
2. 租户隔离。
3. 权限校验。
4. 参数校验。
5. 业务状态校验。
6. 敏感信息保护。
7. 审计追踪。

不能仅凭模型传入的 user_id 或 tenant_id 判断权限，必须依赖经过验证的认证上下文。

#### 18.2.7 MCP 工具错误与重试

| 错误类型       | 处理方式                   |
| -------------- | -------------------------- |
| 网络超时       | 根据策略重试               |
| 参数错误       | 修正参数，不应盲目重试     |
| 权限拒绝       | 终止调用                   |
| 业务状态不允许 | 返回明确业务错误           |
| 服务端内部异常 | 根据错误性质决定重试或降级 |

对于退款、创建工单等有副作用的工具，必须考虑幂等键、业务状态校验和事务边界。

超时不代表服务端一定没有执行成功。

#### 18.2.8 MCP 与 LangGraph 的职责边界

| 技术             | 主要职责                                       |
| ---------------- | ---------------------------------------------- |
| LangGraph        | Agent 状态管理、节点编排、条件路由、Checkpoint |
| MCP              | 标准化外部能力发现和调用                       |
| Business Service | 业务规则和业务操作                             |
| Database         | 业务数据持久化                                 |

LangGraph 决定什么时候调用工具、下一步走哪里；MCP 负责如何标准化连接外部能力。

#### 18.2.9 本节核心结论

1. MCP 是协议，不是 Agent 编排框架。
2. Host 管理 Client，Client 连接 Server。
3. Tools 执行操作，Resources 提供上下文，Prompts 提供模板。
4. MCP Server 应复用现有业务 Service。
5. 权限校验必须由可信服务端执行。
6. 工具重试必须考虑副作用和幂等性。
7. MCP 与 LangGraph 职责互补。

**架构设计原则：协议层负责连接，编排层负责流程，业务层负责规则，数据层负责持久化。**

### 18.3 MCP Server 实现与工具暴露

#### 18.3.1 MCP Server 的核心职责

MCP Server 是外部能力的协议暴露层，负责将已有业务能力按照 MCP 协议提供给客户端。

核心职责：

1. 注册 Tools、Resources、Prompts。
2. 定义工具输入参数 Schema。
3. 接收并解析客户端请求。
4. 调用对应业务处理函数。
5. 将执行结果转换为 MCP 响应。
6. 处理异常和资源生命周期。

MCP Server 不应该承担复杂业务规则，也不应该绕过现有业务 Service。

#### 18.3.2 MCP Tool 的定义

一个 MCP Tool 通常包含：

| 属性        | 作用               |
| ----------- | ------------------ |
| name        | 工具唯一名称       |
| description | 工具用途和调用说明 |
| inputSchema | 输入参数结构       |
| handler     | 实际执行逻辑       |

例如：

```python
async def get_order(order_id: str):
    ...
```

暴露为 MCP Tool 时，需要明确：

- 工具名称：get_order
- 参数：order_id
- 参数类型：string
- 参数约束：不能为空
- 执行函数：get_order

工具描述应该明确告诉模型什么时候使用、需要什么参数，以及有哪些业务限制。

#### 18.3.3 输入 Schema 与业务校验

Schema 校验和业务校验是两个不同层次。

**第一层：工具 Schema 校验**

负责参数结构和基础类型约束：

- 必填字段。
- 字段类型。
- 枚举范围。
- 基础格式。
- 参数结构。

**第二层：业务校验**

由业务 Service 负责：

- 订单是否存在。
- 当前用户是否有权访问。
- 订单是否允许退款。
- 退款金额是否超过可退金额。
- 当前业务状态是否允许操作。

例如：

```text
MCP Tool Schema
       |
基础参数校验
       |
认证与权限校验
       |
Business Service
       |
业务规则校验
       |
Database
```

Schema 合法不代表业务操作合法。

#### 18.3.4 MCP Server 与 Business Service 的适配

推荐使用 Adapter 模式，将 MCP 协议与业务逻辑隔离。

```text
MCP Client
    |
MCP Server
    |
Tool Handler
    |
Business Service
    |
Repository
    |
Database
```

例如：

```python
async def create_ticket_tool(
    order_id: str,
    description: str,
):
    return await ticket_service.create_ticket(
        order_id=order_id,
        description=description,
    )
```

这里的 Tool Handler 只负责适配参数和返回值。

真正的工单创建规则仍然属于 `ticket_service`。

这样可以保证：

- REST API 和 MCP 复用同一业务规则。
- 权限逻辑集中管理。
- 数据库事务边界一致。
- 业务测试不依赖 MCP 协议实现。

#### 18.3.5 MCP Server 生命周期管理

MCP Server 不是简单的函数集合，还需要管理运行生命周期。

典型生命周期：

```text
创建 Server
    |
初始化配置
    |
建立连接
    |
注册能力
    |
运行服务
    |
接收请求
    |
关闭服务
    |
释放资源
```

需要重点管理：

- 数据库连接池。
- HTTP 客户端。
- 外部服务连接。
- MCP Session。
- 后台任务。
- 进程退出时的资源清理。

不要在每次工具调用时重复创建全局客户端或连接池。

同时要明确资源归属，避免关闭一个 Session 时误关闭其他请求仍在使用的共享资源。

#### 18.3.6 MCP 工具异常处理

工具异常需要区分业务错误和系统错误。

| 错误类型       | 处理方式                     |
| -------------- | ---------------------------- |
| 参数错误       | 返回参数校验错误             |
| 业务规则不允许 | 返回明确业务错误             |
| 权限不足       | 拒绝执行                     |
| 外部服务超时   | 根据策略判断是否重试         |
| 数据库异常     | 记录内部日志，返回安全错误   |
| 未知异常       | 统一异常处理，不暴露内部堆栈 |

核心原则：

**对外返回可理解、可控的错误，对内保留完整诊断信息。**

不要把数据库连接串、内部堆栈、密钥和敏感业务数据直接返回给模型。

#### 18.3.7 多租户 MCP Server 安全设计

多租户环境下，不能信任模型任意传入的 `tenant_id`。

推荐：

```text
MCP Client
    |
认证信息
    |
MCP Server
    |
验证身份
    |
构建可信调用上下文
    |
Business Service
    |
租户与权限校验
    |
Database
```

需要保证：

1. 身份来自可信认证机制。
2. 租户信息来自可信上下文。
3. 工具调用执行前检查权限。
4. 业务 Service 再次执行必要的资源级权限校验。
5. 数据库查询始终遵循租户隔离。
6. 审计记录能够关联调用主体和工具调用。

工具参数中的租户 ID 即使通过 Schema 校验，也不能因此成为可信身份。

#### 18.3.8 MCP Server 测试策略

建议覆盖以下测试：

| 测试层次      | 核心内容                      |
| ------------- | ----------------------------- |
| Tool 注册测试 | 名称、描述、Schema 正确       |
| 参数测试      | 必填、类型、非法参数          |
| Handler 测试  | 正确调用业务 Service          |
| 业务测试      | 订单状态、退款规则等          |
| 权限测试      | 未授权、跨租户访问            |
| 异常测试      | 超时、业务异常、未知异常      |
| 生命周期测试  | 初始化、关闭、资源释放        |
| 协议集成测试  | MCP Client 与 Server 实际通信 |

尤其要区分：

- 单元测试：验证 Handler 和业务适配。
- 协议集成测试：验证真实 MCP 请求与响应。
- 业务集成测试：验证真实业务 Service 和数据库行为。

不能只测试 Python 函数调用成功，就认为 MCP Server 已经通过验收。

#### 18.3.9 本节核心结论

1. MCP Tool 需要明确名称、描述、参数 Schema 和执行函数。
2. Schema 校验不等于业务校验。
3. MCP Server 应通过 Adapter 复用现有业务 Service。
4. Server 必须正确管理连接、Session 和资源生命周期。
5. 异常对外安全、对内可诊断。
6. 多租户身份必须来自可信认证上下文。
7. 测试必须覆盖真实协议通信，而不仅是函数调用。

**核心设计原则：MCP Server 是协议适配层，不是新的业务系统。**

### 18.4 MCP Client 接入与 LangGraph 集成

#### 18.4.1 MCP Client 的职责

MCP Client 是 AI 应用连接 MCP Server 的协议客户端。

主要负责：

1. 建立与 MCP Server 的连接。
2. 完成协议初始化。
3. 发现 Server 暴露的能力。
4. 获取 Tools、Resources、Prompts。
5. 发起工具调用。
6. 接收并解析执行结果。
7. 管理连接与 Session 生命周期。

MCP Client 不负责具体业务规则，也不负责整个 Agent 工作流的编排。

#### 18.4.2 MCP 工具发现

MCP Client 连接 Server 后，可以通过协议发现工具。

典型流程：

```text
MCP Client
    |
建立连接
    |
协议初始化
    |
请求工具列表
    |
MCP Server 返回 Tools
    |
解析工具名称和 Schema
    |
构建 Agent 可用工具
```

工具发现通常涉及：

- 工具名称。
- 工具描述。
- 输入参数 Schema。
- 工具执行能力。

Agent 不应该凭空猜测工具名称和参数，而应该使用实际发现的工具定义。

#### 18.4.3 MCP Tool 到 LangGraph Tool 的适配

MCP Tool 和 LangGraph/LangChain Tool 属于不同层次的工具抽象。

MCP Tool 是协议层暴露的远程能力。

LangGraph Tool 是 Agent 工作流中可以调用的工具。

需要通过适配层将两者连接：

```text
MCP Server
    |
MCP Tool Definition
    |
MCP Client
    |
Tool Adapter
    |
LangChain Tool
    |
LangGraph Agent
```

适配层主要负责：

- 将 MCP Input Schema 转换为 Agent 可理解的参数定义。
- 将工具调用请求转发给 MCP Client。
- 将 MCP 返回结果转换为 Agent 可处理的结果。
- 统一处理调用异常和超时。

不要让 LangGraph 直接依赖 MCP Server 的内部实现。

#### 18.4.4 多 MCP Server 与工具命名空间

一个 Agent 可以连接多个 MCP Server。

例如：

```text
                 Agent
                   |
              MCP Clients
                   |
       +-----------+-----------+
       |           |           |
       v           v           v
   Order MCP   Refund MCP   Knowledge MCP
       |           |           |
   查询订单      申请退款      检索知识
```

不同 Server 可能暴露相同名称的工具。

例如：

- Order Server：`get_order`
- Logistics Server：`get_order`

如果直接注册成同名工具，可能出现覆盖或调用歧义。

建议使用明确的命名空间：

```text
order__get_order
logistics__get_order
refund__apply_refund
knowledge__search
```

同时保留工具来源信息，方便审计和故障定位。

#### 18.4.5 工具列表动态刷新

MCP Server 暴露的工具可能发生变化。

例如：

- 新增工具。
- 删除工具。
- 修改工具参数。
- 修改工具描述。

MCP Client 不能永远依赖启动时的工具列表。

需要根据协议能力和客户端策略处理工具变更通知或重新发现。

动态刷新时还要考虑：

1. 已经开始执行的调用如何处理。
2. 正在运行的 Agent 是否继续使用旧工具定义。
3. Schema 变更如何兼容。
4. 工具删除后如何处理旧调用。
5. 缓存何时失效。

推荐对工具定义进行版本或指纹管理，避免工具定义发生变化时，Agent 仍然使用过期 Schema。

#### 18.4.6 MCP 工具的超时与重试

MCP 工具调用属于外部依赖，必须考虑网络故障和服务异常。

需要设计：

- 连接超时。
- 请求超时。
- 最大重试次数。
- 指数退避。
- 熔断或降级策略。
- 错误分类。

尤其要注意副作用操作。

例如退款工具：

```text
Agent 调用退款
      |
MCP Server 执行退款
      |
退款成功
      |
响应返回途中网络超时
      |
Agent 没有收到成功响应
```

此时不能简单认为退款没有发生，再执行一次退款。

应该使用幂等键和业务状态查询确认执行结果。

**超时只说明调用方没有及时获得响应，不代表服务端没有执行操作。**

#### 18.4.7 MCP Client 的安全隔离

多个 MCP Server 不应该默认共享无限权限。

需要分别管理：

- Server 地址。
- 连接凭证。
- 认证方式。
- 授权范围。
- 工具调用策略。
- 超时与资源限制。

同时要考虑工具最小权限原则。

例如：

| Agent           | 允许访问的工具     |
| --------------- | ------------------ |
| Order Agent     | 查询订单           |
| Refund Agent    | 查询订单、申请退款 |
| Knowledge Agent | 检索知识库         |

不能因为 Agent 连接了一个 MCP Server，就把 Server 暴露的全部工具开放给所有 Agent。

最终权限仍然必须由可信服务端执行校验。

#### 18.4.8 MCP 工具与 LangGraph State

LangGraph State 用于管理工作流执行过程中需要传递的状态。

MCP 工具返回结果后，应将必要的业务结果写入 Graph State。

例如：

```python
class AgentState(TypedDict):
    user_query: str
    order_info: dict | None
    logistics_info: dict | None
    tool_errors: list
    final_answer: str | None
```

典型执行过程：

```text
Agent Node
    |
调用 MCP Tool
    |
MCP Client 返回结果
    |
Tool Adapter 转换结果
    |
更新 Graph State
    |
后续 Node 继续执行
```

需要区分：

| 对象                | 是否应该放入 Graph State   |
| ------------------- | -------------------------- |
| 订单查询结果        | 是                         |
| 物流查询结果        | 是                         |
| 工具错误信息        | 必要时保存                 |
| MCP Client 连接对象 | 否                         |
| 数据库连接池        | 否                         |
| MCP Session 对象    | 通常不应作为业务状态持久化 |

Graph State 应保存业务执行所需的数据，而不是基础设施连接对象。

#### 18.4.9 MCP 与 Checkpoint 恢复

LangGraph Checkpoint 用于持久化工作流状态。

当 Agent 执行过程中发生中断，可以从已有状态恢复。

但需要特别注意：

**Checkpoint 恢复不等于自动保证 MCP 工具调用不会重复。**

例如：

```text
Checkpoint A
    |
调用退款 MCP Tool
    |
服务端退款成功
    |
Agent 进程崩溃
    |
从 Checkpoint A 恢复
    |
再次调用退款工具
```

如果没有幂等控制，可能发生重复退款。

因此需要结合：

- 工具调用 ID。
- 业务幂等键。
- 执行状态持久化。
- 业务结果确认。
- 恢复前状态检查。

对于有副作用的工具，必须把工作流恢复和业务执行幂等性一起设计。

#### 18.4.10 本节核心结论

1. MCP Client 负责连接、发现和调用 MCP Server。
2. MCP Tool 需要经过适配层才能接入 LangGraph。
3. 多 Server 工具应使用明确命名空间。
4. 工具列表需要考虑动态刷新和 Schema 变更。
5. 外部工具调用必须设计超时、错误分类和重试策略。
6. 不同 Agent 应使用最小权限原则。
7. Graph State 保存业务状态，不保存连接池等基础设施对象。
8. Checkpoint 恢复必须考虑工具副作用和幂等性。

**核心设计原则：MCP Client 管连接，Tool Adapter 管转换，LangGraph 管执行状态，Business Service 管业务结果。**

### 18.5 多 Agent 任务编排与状态协作

#### 18.5.1 多 Agent 编排的核心目标

多 Agent 编排不是简单地让多个 Agent 互相调用，而是将复杂任务拆分为多个具有明确依赖关系的子任务，再由协调层统一管理。

核心目标：

1. 将整体任务拆分为可独立执行的子任务。
2. 明确子任务之间的依赖关系。
3. 合理安排串行和并行执行。
4. 管理子任务状态和结果。
5. 处理局部失败和恢复。
6. 保证整体执行过程可追踪。

Supervisor 负责整体任务控制，专业 Agent 负责领域任务执行。

#### 18.5.2 任务拆分与依赖关系

以售后退款场景为例：

用户提出：

```text
我的订单一直没有收到，可以退款吗？
```

需要完成：

- 查询订单。
- 查询物流。
- 判断物流异常。
- 判断是否满足退款条件。
- 执行退款申请。

这些任务并不是完全独立的。

例如，退款判断必须依赖订单信息和物流信息。

因此需要建立任务依赖关系。

```text
          Supervisor
               |
       +-------+-------+
       |               |
       v               v
   Order Agent    Logistics Agent
       |               |
       +-------+-------+
               |
           汇总结果
               |
               v
         Refund Agent
               |
               v
           退款处理
```

订单查询和物流查询可以并行执行，退款判断则需要等待前置结果。

#### 18.5.3 DAG 任务编排

多 Agent 工作流可以使用 DAG（有向无环图）描述任务依赖关系。

例如：

```text
          Start
            |
      +-----+-----+
      |           |
      v           v
   Order       Logistics
      |           |
      +-----+-----+
            |
            v
      Refund Check
            |
            v
       Refund Apply
            |
            v
           End
```

DAG 的核心特征：

- 节点代表任务。
- 有向边代表依赖关系。
- 没有循环依赖。
- 无依赖关系的任务可以并行执行。
- 有依赖关系的任务必须等待前置任务完成。

注意：任务依赖关系应该由业务流程决定，而不是简单根据 Agent 数量决定执行顺序。

#### 18.5.4 并行任务执行

当多个子任务互不依赖时，可以并行执行。

例如：

```python
order_result, logistics_result = await asyncio.gather(
    query_order(),
    query_logistics(),
)
```

并行执行可以减少整体等待时间。

但需要考虑：

1. 每个任务的独立超时。
2. 并发数量限制。
3. 部分任务失败。
4. 结果汇总。
5. 状态更新冲突。
6. 外部服务限流。

`asyncio.gather()` 只是并发执行机制，不等于完整的任务调度和故障恢复方案。

#### 18.5.5 并行状态更新与合并策略

多个 Agent 并行执行时，最容易出现的问题是同时修改共享状态。

例如：

```python
state["result"] = order_result
state["result"] = logistics_result
```

两个任务都写入同一个字段，可能造成结果覆盖。

推荐明确字段归属：

```python
class AgentState(TypedDict):
    order_result: dict | None
    logistics_result: dict | None
    refund_result: dict | None
    errors: list
```

每个 Agent 更新自己负责的字段。

对于多个任务都需要更新的集合字段，应定义明确的合并策略，例如追加、去重或按任务 ID 聚合。

在 LangGraph 中，还需要根据并行节点的执行方式合理设计 State Reducer，避免并发更新产生冲突。

#### 18.5.6 子任务状态管理

建议为每个子任务维护明确状态：

| 状态      | 含义         |
| --------- | ------------ |
| PENDING   | 等待执行     |
| RUNNING   | 正在执行     |
| SUCCEEDED | 执行成功     |
| FAILED    | 执行失败     |
| RETRYING  | 正在重试     |
| SKIPPED   | 根据流程跳过 |
| CANCELLED | 已取消       |

整体任务状态不能简单等于所有子任务状态的集合。

例如：

- 订单查询成功。
- 物流查询成功。
- 退款判断失败。

此时整体任务不能标记成功。

需要由 Supervisor 根据任务依赖和业务规则决定最终状态。

#### 18.5.7 部分失败与降级策略

多 Agent 系统应该支持部分成功。

例如：

```text
Order Agent       SUCCEEDED
Logistics Agent   SUCCEEDED
Knowledge Agent   FAILED
Refund Agent      PENDING
```

此时应该：

1. 保留已经完成的任务结果。
2. 判断失败任务是否可以重试。
3. 判断失败任务是否属于关键依赖。
4. 根据业务规则决定是否降级。
5. 必要时终止工作流或转人工处理。

不能因为一个非关键 Agent 失败，就无条件丢弃其他 Agent 的成功结果。

同样，也不能因为部分任务成功，就把整个任务标记为成功。

#### 18.5.8 循环调用与执行预算

多 Agent 之间可能形成循环调用。

例如：

```text
Supervisor
    |
    v
Order Agent
    |
    v
Refund Agent
    |
    v
Supervisor
    |
    v
Order Agent
```

如果没有约束，可能出现无限调用。

需要设置：

- 最大协作深度。
- 最大 Agent 调用次数。
- 最大 Token 预算。
- 单任务执行时间上限。
- 循环检测。
- 明确终止条件。

执行预算应该由协调层统一控制，而不是完全交给各个 Agent 自行决定。

#### 18.5.9 多 Agent 与 Checkpoint 恢复

长时间运行的任务需要持久化执行状态。

建议保存：

- 全局任务 ID。
- 子任务 ID。
- 子任务状态。
- 已完成的任务结果。
- 任务依赖关系。
- 当前执行节点。
- 重试次数。
- 必要的业务幂等标识。

Checkpoint 恢复时：

```text
读取 Checkpoint
      |
恢复 Graph State
      |
检查子任务状态
      |
确认未完成任务
      |
检查外部副作用执行结果
      |
继续执行
```

特别注意：

**恢复工作流不等于可以安全重复执行外部操作。**

对于退款、创建工单等副作用操作，必须结合幂等键和业务执行状态确认，避免恢复后重复执行。

#### 18.5.10 多 Agent 结果汇总

Supervisor 不应该直接相信所有子 Agent 的自然语言结论。

推荐使用结构化结果：

```python
class AgentTaskResult(TypedDict):
    task_id: str
    agent_name: str
    status: str
    data: dict
    error_code: str | None
```

Supervisor 根据：

- 子任务状态。
- 结构化业务数据。
- 业务规则。
- 可信执行结果。

决定下一步工作流。

对于退款申请，必须区分：

- 退款资格判断通过。
- 退款申请已提交。
- 退款申请已受理。
- 退款实际到账。

这些状态不能混为一谈。

#### 18.5.11 本节核心结论

1. 多 Agent 编排需要明确任务依赖关系。
2. 无依赖任务可以并行执行。
3. 并行状态更新必须有明确字段归属和合并策略。
4. Supervisor 必须统一管理子任务状态。
5. 部分失败需要保留成功结果并按业务规则恢复。
6. 必须限制 Agent 协作深度、调用次数和执行预算。
7. Checkpoint 恢复必须考虑外部副作用和幂等性。
8. 任务完成状态必须以可信业务结果为依据。

**核心设计原则：任务依赖决定执行顺序，Supervisor 管理整体状态，专业 Agent 执行领域任务，Checkpoint 保证工作流可恢复。**

### 18.6 多 Agent 通信、上下文传递与结果汇总

#### 18.6.1 Agent 间通信的核心模式

多 Agent 协作需要明确的信息传递方式，常见模式包括：

- **Supervisor 调用**：Supervisor 主动调用专业 Agent，控制任务分配与结果汇总。
- **消息传递**：Agent 之间通过结构化消息传递任务、结果和状态。
- **Handoff**：当前 Agent 将控制权交给另一个 Agent，由后者继续执行任务。

企业级系统通常优先采用 Supervisor 统一协调，避免 Agent 之间形成不可控的调用关系。

核心原则：

- 明确谁负责发起任务。
- 明确谁负责执行任务。
- 明确谁负责汇总最终结果。
- 避免多个 Agent 互相调用形成循环。

#### 18.6.2 上下文传递与最小化原则

Agent 之间不应该无条件共享完整上下文。

例如，Refund Agent 处理退款资格判断时，只需要：

- 订单 ID。
- 订单状态。
- 退款申请信息。
- 必要的业务规则。
- 当前任务 ID。

不需要接收 Logistics Agent 的全部内部推理和检索历史。

上下文传递原则：

1. 只传递当前任务所需的信息。
2. 使用结构化数据，而不是拼接大量自然语言。
3. 避免重复传递相同内容。
4. 敏感信息遵循最小权限原则。
5. 保留必要的数据来源和业务关联 ID。

上下文越大，不代表 Agent 越聪明，反而可能增加 Token 成本、噪声和信息泄漏风险。

#### 18.6.3 对话历史与任务状态分离

两者解决的是不同问题：

| 类型             | 主要职责                          |
| ---------------- | --------------------------------- |
| 对话历史         | 记录用户与 Agent 的交互内容       |
| 全局任务状态     | 记录整个任务的执行进度            |
| 子任务状态       | 记录各专业 Agent 的执行结果       |
| Agent 内部上下文 | 保存当前 Agent 执行任务所需的信息 |

不能只依靠对话历史推断业务执行状态。

例如：

用户看到“退款申请已提交”，不代表退款已经到账。

真正的业务状态应该来自可信业务系统，而不是模型根据对话内容推断。

#### 18.6.4 上下文摘要与证据保留

当上下文过长时，可以通过摘要降低传递成本。

但摘要不能简单地只保留自然语言结论。

应该保留：

- 核心业务事实。
- 当前任务状态。
- 已完成和未完成事项。
- 关键决策及其依据。
- 必要的证据引用。
- 数据来源和时间信息。

例如：

```python
{
    "summary": "订单符合退款申请条件",
    "order_id": "ORD-1001",
    "decision": "eligible",
    "evidence": [
        {
            "source": "order_service",
            "record_id": "ORD-1001",
            "field": "status",
            "value": "completed"
        }
    ]
}
```

**重要：压缩上下文不能丢失影响业务决策的关键证据。**

#### 18.6.5 Agent 输出协议与 Schema

每个专业 Agent 应返回统一、可解析的结构化结果。

例如：

```python
{
    "task_id": "task-001",
    "agent": "refund_agent",
    "status": "succeeded",
    "result": {
        "eligible": True,
        "reason": "订单符合退款条件"
    },
    "evidence": [],
    "error": None,
    "metadata": {
        "duration_ms": 1200
    }
}
```

建议统一包含：

- `task_id`：关联子任务。
- `agent`：结果来源。
- `status`：执行状态。
- `result`：业务结果。
- `evidence`：必要证据。
- `error`：错误信息。
- `metadata`：耗时、版本等辅助信息。

Schema 校验保证数据结构正确，但不代表业务结论一定正确。

#### 18.6.6 多 Agent 结果汇总与冲突处理

Supervisor 不能简单地把所有 Agent 的自然语言结果拼接起来。

需要执行：

1. 校验每个 Agent 的输出 Schema。
2. 检查任务是否完成。
3. 检查结果是否满足依赖关系。
4. 检查结果之间是否存在冲突。
5. 根据数据来源、可信度、时间和业务规则判断。
6. 保留结果来源，确保能够追踪。
7. 无法解决的冲突交由人工处理。

例如：

- Order Agent：订单状态为已完成。
- Refund Agent：退款资格符合。
- Payment Agent：退款尚未到账。

这三个结果并不矛盾，分别描述不同业务阶段。

Supervisor 应区分：

- 退款资格通过。
- 退款申请已提交。
- 退款申请已受理。
- 退款已经到账。

不能将资格通过直接汇总成退款成功。

#### 18.6.7 多 Agent 协作中的安全边界

Agent 输出不能天然视为可信指令。

需要防范：

- Prompt Injection。
- 恶意或异常子 Agent 输出。
- 跨租户数据泄漏。
- 未授权工具调用。
- 敏感信息在上下文中扩散。

关键原则：

1. 子 Agent 输出作为数据处理，而不是自动作为新指令执行。
2. 通过 Schema 校验结构。
3. 通过业务服务校验业务规则。
4. 通过服务端身份上下文校验租户和权限。
5. 不信任模型传递的 `tenant_id`、`user_id` 等身份字段。
6. 记录调用来源和关键操作审计信息。

#### 18.6.8 本节核心总结

多 Agent 通信的重点不是让 Agent 之间自由聊天，而是建立可靠的信息协作协议。

企业级实现需要保证：

- 通信方式明确。
- 上下文最小化。
- 对话历史与任务状态分离。
- 摘要保留关键证据。
- 输出结构统一。
- 结果汇总可验证。
- 冲突处理有明确策略。
- 数据权限和安全边界清晰。

**最终原则：Agent 之间传递的是有边界、可验证、可追踪的任务数据，而不是无约束地共享上下文。**

### 18.7 多 Agent 系统的故障处理、超时控制与恢复机制

#### 18.7.1 多 Agent 故障隔离

多 Agent 系统中，一个子 Agent 失败，不应该默认导致整个任务失败。

例如，售后任务包含：

- Order Agent：查询订单。
- Refund Agent：判断退款资格。
- Logistics Agent：查询物流。
- Knowledge Agent：检索售后政策。

当 Logistics Agent 失败时，其他 Agent 可能已经成功完成任务。

Supervisor 应根据任务依赖和业务重要性决定：

- 重试失败任务。
- 使用降级结果。
- 跳过非关键任务。
- 终止整个任务。
- 转交人工处理。

核心原则：**故障隔离，保留有效结果，不扩大故障影响范围。**

#### 18.7.2 超时控制与超时语义

每个 Agent 和工具调用都应该设置超时。

常见超时层次：

| 层次          | 控制目标        |
| ------------- | --------------- |
| Tool Timeout  | 单次工具调用    |
| Agent Timeout | 单个 Agent 执行 |
| Task Timeout  | 子任务执行      |
| Run Timeout   | 整体 Agent Run  |

超时需要逐层传递，避免子任务执行时间超过整体任务预算。

特别注意：

**客户端超时不代表服务端没有执行。**

例如：

1. Refund Agent 提交退款申请。
2. 服务端已经成功处理。
3. 响应返回途中发生网络故障。
4. 客户端等待超时。

此时直接重试，可能重复提交退款申请。

因此超时后需要结合幂等键、业务查询和服务端执行状态确认结果。

#### 18.7.3 重试策略与退避机制

常见重试策略：

- 固定间隔重试。
- 指数退避。
- 指数退避 + 随机抖动。

指数退避示例：

```python
delay = min(
    base_delay * (2 ** retry_count),
    max_delay
)
```

加入随机抖动可以避免大量请求同时重试。

重试必须具备：

- 最大重试次数。
- 最大等待时间。
- 错误类型判断。
- 超时预算控制。
- 幂等保障。

不能对所有错误无差别重试。

| 错误类型         | 常见处理       |
| ---------------- | -------------- |
| 网络临时故障     | 可以重试       |
| 服务端临时不可用 | 可以重试       |
| 限流             | 退避后重试     |
| 参数校验失败     | 不重试         |
| 权限不足         | 不重试         |
| 业务状态不允许   | 通常不重试     |
| 执行结果未知     | 先确认业务状态 |

#### 18.7.4 幂等控制与副作用保护

对于退款、订单修改、审批提交等操作，必须考虑重复执行。

建议使用业务幂等键：

```python
idempotency_key = (
    f"{run_id}:"
    f"{task_id}:"
    f"{operation}"
)
```

服务端应保证相同幂等键不会重复产生业务副作用。

注意：

- 幂等键需要稳定。
- 重试时不能随意生成新键。
- 服务端需要持久化幂等执行结果。
- 需要处理并发请求。
- 需要考虑幂等记录的生命周期。

**幂等不是客户端约定，而是服务端必须落实的业务保障。**

#### 18.7.5 部分成功与最终状态判定

多 Agent 任务可能出现部分成功。

例如：

| 子任务       | 状态      |
| ------------ | --------- |
| 订单查询     | SUCCEEDED |
| 退款资格判断 | SUCCEEDED |
| 物流查询     | FAILED    |
| 政策检索     | SUCCEEDED |

Supervisor 不能简单地将整个任务标记为成功或失败。

需要根据业务依赖判断：

- 核心任务是否完成。
- 失败任务是否影响最终业务结果。
- 是否允许降级。
- 是否需要人工介入。

可以定义整体状态：

- SUCCEEDED：全部必要任务成功。
- PARTIAL_SUCCESS：核心任务完成，但存在非关键失败。
- FAILED：核心任务无法完成。
- WAITING_APPROVAL：等待人工审批。
- CANCELLED：任务被取消。

状态名称可以根据项目实际统一定义。

#### 18.7.6 Checkpoint 恢复与副作用确认

Checkpoint 能恢复工作流状态，但不能自动保证外部副作用安全。

典型问题：

1. Agent 调用退款接口。
2. 退款服务已经成功执行。
3. Worker 在保存结果前崩溃。
4. 系统从 Checkpoint 恢复。
5. 如果直接重新执行，可能产生重复副作用。

正确恢复流程：

1. 读取 Checkpoint。
2. 获取当前子任务状态。
3. 检查任务幂等标识。
4. 查询外部业务系统的执行状态。
5. 确认是否已经产生副作用。
6. 已执行则恢复结果，未执行才重新执行。
7. 更新任务状态并继续工作流。

**Checkpoint 解决工作流状态恢复，幂等和业务状态确认解决外部副作用重复执行。**

#### 18.7.7 错误分类与异常处理边界

建议至少区分以下错误：

| 错误类别       | 处理责任              |
| -------------- | --------------------- |
| Agent 内部错误 | Agent 执行层          |
| Tool 调用错误  | 工具适配层            |
| MCP 通信错误   | MCP Client            |
| 业务规则错误   | Business Service      |
| 权限错误       | 身份与权限系统        |
| 状态冲突       | Supervisor / 业务服务 |
| 基础设施错误   | Worker / 运行时       |

不同错误需要不同的处理策略。

例如：

- 网络异常可以重试。
- 参数错误需要修正输入。
- 权限错误应该拒绝。
- 业务状态冲突需要重新查询。
- 无法自动恢复的异常应该转人工。

不要把所有异常统一包装成 Agent 执行失败，否则会丢失重要的错误语义。

#### 18.7.8 本节核心总结

企业级多 Agent 系统必须具备完整的可靠性机制：

1. 故障隔离：单个 Agent 失败不应无条件拖垮整个任务。
2. 超时控制：为 Tool、Agent、Task 和 Run 设置时间预算。
3. 智能重试：根据错误类型和重试预算决定是否重试。
4. 幂等保障：避免重复产生业务副作用。
5. 部分成功：保留有效结果，正确判断整体状态。
6. Checkpoint 恢复：恢复任务前确认外部业务执行状态。
7. 错误分类：让不同层处理自己负责的异常。

**最终原则：可靠的多 Agent 系统不仅要能执行任务，还必须能够识别失败、控制重试、保护副作用，并从中断中安全恢复。**

## 19. 安全与审计回归

### 19.1 企业级 Agent 安全回归的目标

安全回归不是单纯检查接口是否返回 401 或 403，而是验证整个 Agent 执行链路是否始终遵守身份、租户、权限和业务规则。

核心覆盖：

- 租户隔离：不能访问其他租户的数据。
- 工具权限：不能通过 Agent 绕过后端授权。
- Prompt Injection：外部内容不能覆盖可信系统指令。
- 敏感信息：不能通过日志、Trace、事件或模型输出泄漏。
- 幂等性：重试和恢复不能重复产生业务副作用。
- 审批安全：审批人、审批对象和审批状态必须经过服务端验证。

### 19.2 身份与租户安全

用户身份和租户身份必须来自经过认证的服务端上下文。

不能信任：

- 模型生成的 user_id。
- 用户输入的 tenant_id。
- 工具参数中自行声明的操作者身份。
- 子 Agent 返回的权限结论。

每次敏感工具调用都必须重新验证操作者权限、租户归属和业务对象状态。

### 19.3 Prompt Injection 防护

用户输入、知识库文档、外部 MCP 响应和工具返回内容都属于不可信数据。

防护原则：

- 外部内容不能覆盖系统指令。
- 不允许模型自行决定权限。
- Tool Allowlist 限制可调用工具。
- 参数 Schema 校验输入结构。
- 业务 Service 再次执行权限与状态校验。
- 退款等敏感操作必须经过审批。

Prompt 防护不能代替后端授权。

### 19.4 敏感数据保护

敏感信息可能出现在：

- 应用日志。
- Agent Run 事件。
- LangSmith Trace。
- Tool 输入输出。
- API 响应。
- 异常信息。

需要建立统一脱敏策略，并通过测试验证敏感字段不会进入不允许的输出位置。

注意：脱敏不能只依赖前端隐藏，必须在服务端数据出口执行。

### 19.5 幂等性与副作用保护

Agent 重试、Worker 崩溃恢复和网络超时都可能导致重复执行。

对于退款、审批和关键工单操作：

- 使用业务幂等标识。
- 在数据库事务中保证关键状态变更一致性。
- 对外部副作用记录执行状态。
- 恢复前确认业务操作是否已经完成。
- 不能把 Checkpoint 当成外部副作用的幂等保证。

### 19.6 PostgreSQL 业务审计

关键业务操作需要持久化审计记录。

建议审计字段：

| 字段          | 含义           |
| ------------- | -------------- |
| tenant_id     | 所属租户       |
| actor_id      | 操作者         |
| action        | 操作类型       |
| resource_type | 资源类型       |
| resource_id   | 资源 ID        |
| occurred_at   | 操作时间       |
| result        | 操作结果       |
| run_id        | 关联 Agent Run |
| metadata      | 必要的扩展信息 |

审计记录应具备明确的事务边界，不能只依赖普通应用日志。

审计记录原则上采用追加式设计，避免业务操作后被静默覆盖。

### 19.7 审计链路关联

需要能够从一条业务 Run 关联查询：

1. Agent 执行记录。
2. Tool 调用记录。
3. 审批申请与审批决定。
4. 退款或工单业务操作。
5. 对应的审计记录。

关联关系必须在数据库和服务端查询层得到验证，不能只依赖前端时间线拼接。

查询必须执行租户隔离和角色权限检查。

### 19.8 安全回归测试

重点测试：

- 跨租户读取和写入被拒绝。
- 无权限角色不能调用敏感工具。
- Prompt Injection 不能触发越权操作。
- 工具参数伪造身份不能绕过授权。
- 敏感字段不会泄漏到日志和 Trace。
- 重复审批不会重复执行。
- Worker 恢复不会重复产生退款等副作用。
- 审计记录完整且可关联查询。
- 无权限用户不能查询其他租户的审计记录。

### 19.9 本节核心原则

安全边界由后端强制执行，不能交给模型判断。

业务副作用必须具备幂等和状态确认机制。

审计记录必须持久化，并且能够关联业务 Run、工具调用、审批决定和最终业务结果。

最终目标是：系统不仅能正确执行，还能证明谁在什么租户下，对什么对象，执行了什么操作，以及最终结果是什么。

## 20. Agent 评估与优化

### 20.1 为什么 Agent 需要评估体系

Agent 能够正常执行，不代表它能够稳定完成业务任务。

企业级 Agent 需要回答几个问题：

- 意图识别是否准确？
- 工具选择是否正确？
- 工具参数是否正确？
- RAG 检索结果是否可靠？
- 最终答案是否有依据？
- 业务任务是否真正完成？
- 执行延迟和模型成本是否可接受？

因此，不能只通过模型回答的主观质量判断 Agent 是否变好。

评估的核心目标：

**将 Agent 的质量从主观感受转化为可量化、可比较、可复现的数据。**

### 20.2 构建 Agent Evaluation Dataset

评估集（Dataset）是 Agent 优化的基础。

结合售后工单 Agent，需要收集不同业务场景：

| 场景     | 评估内容                               |
| -------- | -------------------------------------- |
| 意图识别 | 退款、换货、物流、政策咨询是否识别正确 |
| 工具选择 | 是否选择正确的业务工具                 |
| 工具参数 | 订单 ID、退款金额等参数是否正确        |
| RAG 检索 | 是否检索到正确的政策文档               |
| 答案生成 | 回答是否准确、有依据                   |
| 业务执行 | 是否完成预期业务流程                   |
| 异常处理 | 是否正确拒绝、重试或转人工             |

每条评估数据建议包含：

- `input`：用户输入。
- `expected_output`：预期结果。
- `expected_tool`：预期工具。
- `expected_arguments`：预期工具参数。
- `expected_context`：预期检索依据。
- `expected_behavior`：预期业务行为。

评估集需要版本管理，避免每次优化使用不同的数据集，导致实验结果无法比较。

### 20.3 Agent 核心评估指标

**1. 意图识别准确率**

衡量 Agent 是否正确识别用户意图。

**2. 工具选择正确率**

衡量 Agent 是否选择了预期工具。

例如：用户要求查询物流，Agent 却调用退款工具，属于工具选择错误。

**3. 工具参数正确率**

衡量工具调用参数是否符合预期。

例如：工具选择正确，但订单 ID 错误，仍然属于失败。

**4. RAG 检索质量**

常用指标：

- Recall@K：正确文档是否出现在前 K 个结果中。
- MRR：第一个正确结果的排名情况。
- nDCG：考虑相关性等级的排序质量。
- Context Precision：检索上下文中相关内容的比例。
- Context Recall：参考答案所需信息是否被检索到。

**5. 答案质量**

- Faithfulness：答案是否忠于检索依据。
- Answer Relevance：答案是否切合用户问题。
- Answer Correctness：答案是否符合参考答案或事实。

**6. 业务执行指标**

- Task Completion Rate：任务完成率。
- Human Handoff Rate：人工接管率。
- Failure Rate：失败率。
- Retry Rate：重试率。

### 20.4 LangSmith Dataset 与 Experiment

LangSmith 提供评估数据集和实验管理能力。

核心概念：

| 概念       | 作用                            |
| ---------- | ------------------------------- |
| Dataset    | 保存标准评估样本                |
| Example    | Dataset 中的一条样本            |
| Experiment | 使用某个 Agent 配置运行 Dataset |
| Evaluator  | 根据输出计算评估结果            |
| Feedback   | 保存评估反馈与评分              |

典型实验流程：

1. 收集真实工单样例。
2. 清洗并脱敏。
3. 建立 Dataset。
4. 使用当前 Agent 运行评估，建立 Baseline。
5. 修改 Prompt、模型或检索策略。
6. 使用相同 Dataset 再次运行 Experiment。
7. 比较不同实验的指标。
8. 记录结果和技术取舍。

**关键原则：比较实验时，尽量固定 Dataset 和其他非实验变量。**

### 20.5 Agent 优化实验设计

Agent 的优化不能一次同时修改所有模块。

建议采用单变量实验：

| 实验           | 修改内容               |
| -------------- | ---------------------- |
| Prompt 实验    | 修改 System Prompt     |
| 模型实验       | 比较不同模型           |
| 检索实验       | 调整 Top-K             |
| Reranker 实验  | 开启或关闭重排序       |
| Query 实验     | 比较 Query Rewrite     |
| Agent 路由实验 | 优化意图识别与工具路由 |

每次实验记录：

- 实验版本
- 修改内容
- Dataset 版本
- 评估指标
- 延迟
- Token 用量
- 模型成本
- 最终结论

这样才能知道性能变化究竟来自哪项修改。

### 8.20.6 质量、延迟与成本的权衡

Agent 优化不是单纯追求准确率。

需要同时考虑：

| 指标       | 关注点               |
| ---------- | -------------------- |
| 任务完成率 | 是否真正完成业务任务 |
| 工具正确率 | 是否正确调用业务工具 |
| RAG 质量   | 是否检索到可靠依据   |
| 人工接管率 | 是否频繁需要人工处理 |
| 延迟       | 用户需要等待多久     |
| Token 成本 | 每次执行消耗多少资源 |
| 失败率     | 执行是否稳定         |

例如：

某次优化让任务完成率从 85% 提高到 93%，但平均延迟增加一倍，成本增加三倍。

是否采用，需要结合业务价值和服务目标判断，而不是只看完成率。

### 20.7 自建测试与 LangSmith 评估的边界

这是企业级 Agent 工程中非常重要的边界。

**LangSmith 主要负责 Agent 行为质量评估：**

- Prompt 效果
- 模型输出
- 意图识别
- 工具选择
- RAG 检索
- 答案质量
- 实验对比

**自建自动化测试负责业务正确性和安全性：**

- 租户隔离
- RBAC 权限
- 退款审批
- 工具参数校验
- 幂等性
- 事务一致性
- Run 状态流转
- Checkpoint 恢复
- Prompt Injection 防护

不能因为 LangSmith Experiment 得分高，就认为业务系统可以安全上线。

例如：Agent 成功生成退款申请，不代表退款操作已经通过权限和审批校验。

业务权限必须由后端强制执行，不能依赖模型评估分数。

### 20.8 Agent 优化闭环

完整优化流程：

1. 收集真实业务样例。
2. 建立版本化 Dataset。
3. 运行 Baseline Experiment。
4. 分析失败样本。
5. 定位问题模块。
6. 设计针对性实验。
7. 比较质量、延迟和成本。
8. 通过自建回归测试。
9. 记录优化结果。
10. 将新样例加入评估集。

最终形成：

**数据收集 → 评估 → 问题归因 → 优化实验 → 回归验证 → 持续迭代。**

### 20.9 本节总结

企业级 Agent 不能只追求能够回答问题，而需要证明它能够稳定、正确、低成本地完成业务任务。

核心知识：

- Dataset 是评估基础。
- Experiment 用于比较不同配置。
- Evaluator 将质量转化为指标。
- 单变量实验帮助定位优化效果。
- LangSmith 负责 Agent 行为评估。
- 自建测试负责业务正确性和安全性。
- 最终需要平衡质量、延迟、成本和可靠性。

## 21. 项目级可观测性实战

### 21.1 为什么 Agent 系统需要项目级可观测性

Agent 系统不是一次简单的 HTTP 请求，而是一条跨越多个组件、可能持续数分钟甚至更久的执行链路：

```
API Request
  └── Create Agent Run
        └── Worker
              └── LangGraph
                    ├── Node
                    ├── Model
                    ├── Tool
                    ├── Database
                    └── Checkpoint
```

只看 API 日志无法回答：

- 某个 Run 为什么失败？
- API 创建的 Run 是否被 Worker 正确接管？
- 哪个 Node、Model 或 Tool 最耗时？
- Worker 崩溃恢复后，是否仍属于原来的执行链路？
- 是否发生了重复执行或重复副作用？
- 系统变慢是业务代码、数据库还是外部服务导致的？

因此，需要把 **Trace、Metrics、Logs** 结合起来。

### 21.2 三大可观测性支柱

#### Trace：追踪一次请求的完整执行过程

Trace 用于描述一次请求经过了哪些组件，以及组件之间的父子关系。

核心概念：

- Trace：完整调用链。
- Span：链路中的一个操作。
- Parent Span：当前操作的直接父操作。
- Trace ID：整个链路的唯一标识。
- Span ID：单个操作的唯一标识。
- Span Link：关联不同 Trace 中的 Span。

例如：

```
Trace: abc123

API Request
  └── Create Run
        └── Worker Execute
              └── Graph Invoke
                    ├── Model Call
                    └── Tool Call
```

Trace 主要回答：**发生了什么、在哪里发生、耗时多少、错误在哪里。**

#### Metrics：观察系统整体运行状态

Metrics 是经过聚合的数值型指标，适合监控趋势、容量和告警。

常见指标：

- HTTP 请求总数、错误数和延迟。
- Agent Run 成功数、失败数和执行耗时。
- Worker 存活状态、心跳时间和处理数量。
- Model 调用次数、Token 消耗和延迟。
- Tool 调用次数、错误率和延迟。
- 数据库、Redis 等依赖的健康状态。

Prometheus 常见指标类型：

| 类型      | 用途             | 示例                    |
| --------- | ---------------- | ----------------------- |
| Counter   | 只增不减的累计值 | 请求总数、错误总数      |
| Gauge     | 当前状态值       | Worker 存活数、队列长度 |
| Histogram | 统计分布         | 请求延迟、Run 耗时      |
| Summary   | 分位数统计       | 延迟分位数              |

**低基数原则：** 不要把 `run_id`、`user_id`、`order_id` 等高基数字段作为 Metrics Label，否则会产生大量时间序列，增加 Prometheus 内存和存储压力。

这些身份信息更适合放在 Trace 和 Logs 中。

#### Logs：记录具体事件和上下文

Logs 用于记录可读的事件信息。

项目采用 JSON 结构化日志，统一携带：

- timestamp
- level
- message
- request_id
- trace_id
- run_id
- tenant_id
- module

日志需要脱敏，尤其是：

- password
- token
- api_key
- authorization
- 手机号、邮箱等个人信息
- 用户输入和模型输出中的敏感内容

结构化日志的价值在于可以通过 `trace_id`、`run_id` 快速关联 Trace 和业务执行记录。

### 21.3 OpenTelemetry 与 Trace 上下文传播

OpenTelemetry 提供统一的 Trace、Metrics、Logs 数据采集标准。

项目使用 OpenTelemetry SDK 创建 Span，并通过 OTLP 将遥测数据发送给 Collector。

关键问题是：**Agent Run 由 API 创建，却由独立 Worker 执行，Trace 上下文不能依赖进程内变量传递。**

因此需要跨进程传播上下文：

1. API 创建 Run 时获取当前 Trace Context。
2. 将 `trace_parent`、`trace_state` 持久化到 Run。
3. Worker 接管 Run 时读取上下文。
4. 恢复 Trace Context。
5. 在原有 Trace 下继续创建执行 Span。

W3C Trace Context 的核心字段：

- `traceparent`：传递 Trace ID、Parent Span ID 和采样标志。
- `tracestate`：传递厂商或实现相关的追踪状态。

跨进程传播的核心不是传递某个 Python 对象，而是传递可序列化的上下文信息。

### 21.4 Span 设计与业务链路关联

Span 应围绕有意义的操作创建，而不是每执行一行代码就创建一个 Span。

项目中的主要 Span：

| Span        | 作用                    |
| ----------- | ----------------------- |
| API Request | 记录 HTTP 请求          |
| Run         | 记录 Agent Run 生命周期 |
| Attempt     | 记录一次执行尝试        |
| Node        | 记录 LangGraph 节点执行 |
| Model       | 记录模型调用            |
| Tool        | 记录工具执行            |
| Checkpoint  | 记录状态持久化或恢复    |

设计原则：

- 父子关系表达真实调用关系。
- 同一 Run 的 API 和 Worker 执行应保持 Trace 关联。
- 重试和恢复需要明确记录 Attempt。
- 不同 Trace 之间的关联可以使用 Span Link。
- Span Attribute 只记录必要的低敏感度业务信息。
- 不把完整 Prompt、模型响应、密钥或敏感业务快照写入 Span。

Trace 不应成为业务数据库的替代品。Run 状态和业务结果仍以业务数据库为准。

### 21.5 Prometheus 指标设计

指标应围绕系统运行状态和业务运行结果设计。

例如：

```
http_requests_total
http_request_duration_seconds
agent_runs_total
agent_run_duration_seconds
agent_tool_calls_total
agent_model_tokens_total
worker_alive
worker_last_heartbeat_timestamp
```

设计时重点考虑：

1. Counter 用于累计次数。
2. Gauge 用于当前状态。
3. Histogram 用于延迟分布。
4. Label 只使用有限、稳定的枚举值。
5. 不将 Run ID、用户 ID、订单号等放入 Label。

还需要区分：

- 业务指标：Run 成功率、Tool 错误率。
- 系统指标：CPU、内存、进程状态。
- 依赖指标：数据库连接、Redis 可用性。
- Worker 指标：存活状态、心跳时间、处理情况。

### 21.6 Worker 心跳与健康检查

Worker 是独立后台进程，不能只依赖 API 健康检查判断整个系统是否正常。

项目需要区分：

- Liveness：进程是否仍然存活。
- Readiness：进程是否具备接收或处理任务的条件。
- Heartbeat：Worker 最近一次成功报告存活状态的时间。

一个容易忽略的问题：

如果 Worker 主循环在执行 Run 时长时间等待，主循环顶部的心跳就无法持续更新。

因此，心跳需要独立于长任务执行，使用独立的异步任务周期性更新。

心跳任务还需要正确管理生命周期：

- Worker 启动时立即发送心跳。
- 运行期间周期性更新。
- 心跳异常不能直接导致业务 Worker 退出。
- Worker 关闭时取消心跳任务。
- 关闭后将存活状态更新为不可用。

不能仅凭进程存在就判断 Worker 健康。

### 21.7 可观测性基础设施

项目使用以下组件：

| 组件              | 职责                     |
| ----------------- | ------------------------ |
| OpenTelemetry SDK | 生成遥测数据             |
| OTel Collector    | 接收、处理、转发遥测数据 |
| Tempo             | 存储和查询 Trace         |
| Prometheus        | 采集和存储 Metrics       |
| Loki              | 存储和查询 Logs          |
| Grafana           | 统一可视化与关联分析     |

典型数据流：

```
API / Worker
     │
     ├── Trace
     ├── Metrics
     └── Logs
          │
          ▼
    OTel Collector
          │
     ┌────┼─────┐
     ▼    ▼     ▼
   Tempo Prom Loki
     └────┼─────┘
          ▼
       Grafana
```

各组件职责应保持清晰：

- Collector 负责接收与转发。
- Tempo 负责 Trace。
- Prometheus 负责 Metrics。
- Loki 负责 Logs。
- Grafana 负责统一展示和关联查询。

可观测性基础设施应与业务应用解耦，基础设施不可用不能直接阻断 Run 执行。

### 21.8 故障恢复与可观测性验证

可观测性不能只验证接口返回了数据，还要验证真实故障场景。

项目重点验证：

1. API 创建 Run 后，Worker 是否能在同一 Trace 中继续执行。
2. Node、Model、Tool Span 是否正确关联。
3. Worker 崩溃后重启，原 Run 是否能恢复。
4. 恢复后的 Span 是否保持正确的 Trace 关联。
5. Checkpoint 和 Tool 执行是否能在 Trace 中定位。
6. Worker 长时间执行时，心跳是否持续更新。
7. Collector 不可用时，业务执行是否仍然成功。
8. Prometheus 是否能够从容器内部抓取 Worker Metrics。
9. Logs 是否能通过 Trace ID 和 Run ID 关联查询。
10. 敏感信息是否在最终日志输出中被清除。

尤其要注意：

**Trace 中出现了某个 Tool Span，不代表业务副作用一定成功；Trace 是观测数据，不是业务事实来源。**

业务状态、审批状态和资金结果仍必须通过数据库及领域服务验证。

### 21.9 本章总结

项目级可观测性的核心是：

- Trace 负责还原单次执行链路。
- Metrics 负责观察整体运行趋势。
- Logs 负责记录具体事件。
- OpenTelemetry 负责统一采集标准。
- Collector 负责遥测数据转发。
- Tempo、Prometheus、Loki 分别承担数据存储。
- Grafana 提供统一观测入口。
- W3C Trace Context 解决 API 与 Worker 的跨进程关联。
- 独立心跳任务解决长时间执行期间的 Worker 存活判断。
- 脱敏和低基数设计保证观测系统可控。
- 故障演练验证可观测性系统在真实异常下仍然可靠。

最终目标不是让系统产生更多日志，而是让我们能够快速回答：

**哪个 Run 出了问题、问题发生在哪个环节、为什么发生，以及是否影响了真实业务。**

## 22. CI/CD、前端与后端部署

### 22.1 为什么 Agent 项目需要完整部署体系

普通 Web 项目的部署重点是应用可用，而 Agent 系统还需要保证：

- 后台 Run 不因发布而丢失。
- Worker 能够优雅退出和恢复任务。
- 新旧版本之间的数据库结构兼容。
- SSE 连接能够处理断线和重连。
- Checkpoint、事件和业务状态保持一致。
- Tool 调用的副作用不会因为重试而重复。
- 模型、工具、RAG 等依赖具备可观测性。

部署目标不只是服务启动成功，而是系统能够安全发布、稳定运行和故障恢复。

Agent 生产部署需要同时考虑三个层面：

| 层面 | 核心问题 |
|---|---|
| 应用部署 | API、前端、Worker 如何运行 |
| 数据部署 | 数据库迁移、持久化和版本兼容 |
| 运行保障 | 健康检查、任务恢复、监控和回滚 |

### 22.2 CI：持续集成

CI（Continuous Integration）的目标是让每次代码变更都经过自动化质量验证。

典型流水线：

1. 代码检出。
2. 安装依赖。
3. 静态检查（Ruff、TypeScript、Oxlint）。
4. 后端自动化测试。
5. 前端自动化测试。
6. 前端生产构建。
7. Docker 镜像构建。
8. 制品检查与安全扫描。

核心原则：

- CI 失败，不允许进入部署阶段。
- 测试应尽可能使用真实数据库验证关键事务行为。
- 测试环境与生产环境的配置必须明确区分。
- 不允许将真实密钥写入代码、镜像或日志。
- CI 应尽量验证最终生产构建，而不只是开发环境。

CI 的核心价值是：在代码进入生产环境之前，尽早发现问题。

### 22.3 CD：持续交付与持续部署

CD（Continuous Delivery / Continuous Deployment）负责将经过 CI 验证的制品发布到目标环境。

需要区分：

- 持续交付：制品随时可以发布，生产发布可能需要人工批准。
- 持续部署：通过自动化流程直接发布到生产环境。

推荐部署流程：

1. 确定发布版本和镜像 Tag。
2. 准备生产环境配置和 Secret。
3. 备份关键数据。
4. 执行数据库迁移。
5. 部署后端 API。
6. 部署 Worker。
7. 部署前端。
8. 执行健康检查。
9. 执行关键业务冒烟测试。
10. 确认发布成功或启动回滚。

生产环境应该使用不可变的版本化制品，避免直接使用 `latest` 作为唯一版本标识。

建议使用 Git Commit SHA 或镜像 Digest：

```text
backend:159ef088
frontend:159ef088
```

这样可以准确追踪生产环境运行的是哪个版本。

### 22.4 Docker 与服务部署结构

Agent 项目至少涉及以下服务：

| 服务 | 职责 |
|---|---|
| Frontend | React 前端 |
| Backend API | 处理 HTTP、SSE 和业务 API |
| Worker | 执行后台 Agent Run |
| PostgreSQL | 业务数据、Run、Event、Checkpoint 等持久化 |
| Redis | 队列、缓存或其他协调能力，以项目实际架构为准 |
| Nginx | 静态资源服务和反向代理 |

整体结构：

```text
                  Internet
                      │
                      ▼
                    Nginx
                  /        \
                 ▼          ▼
             Frontend      API
                            │
                       ┌────┴────┐
                       ▼         ▼
                  PostgreSQL   Redis
                       ▲
                       │
                     Worker
                       │
                       ▼
                 Agent Execution
```

需要注意：

- API 与 Worker 可以使用同一后端代码，但运行职责不同。
- API 扩容不等于 Worker 扩容。
- Worker 数量需要结合任务并发、数据库连接池和模型限流设计。
- 数据库和持久化存储不能依赖容器临时文件系统。
- 服务间通过明确的网络和配置进行通信。

#### 22.4.1 前端 Docker 多阶段构建

React + Vite 项目不应该在生产环境运行 Vite 开发服务器。

推荐使用多阶段构建：

```dockerfile
FROM node:22-alpine AS builder

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

FROM nginx:alpine

COPY --from=builder /app/dist /usr/share/nginx/html
```

两个阶段职责不同：

| 阶段 | 职责 |
|---|---|
| Builder | 安装依赖、编译前端 |
| Runtime | 使用 Nginx 提供静态文件 |

这样可以避免生产镜像包含 Node 开发环境、源码和构建依赖。

注意：

- 使用 `npm ci` 保证依赖锁文件一致。
- 不要把 `.env`、本地依赖目录、Git 历史复制进镜像。
- 前端构建变量可能被编译进静态资源。
- `VITE_*` 变量不能存放 JWT Secret、数据库密码等服务端秘密。

#### 22.4.2 后端 Docker 镜像

后端使用独立镜像运行 FastAPI。

API 和 Worker 可以复用同一后端镜像，但使用不同启动命令：

```text
API:
uvicorn app.main:app --host 0.0.0.0 --port 8000

Worker:
python -m app.workers.agent_runs
```

生产镜像需要考虑：

- 固定基础镜像版本。
- 依赖安装可复现。
- 优先使用非 root 用户。
- 不复制测试数据和本地配置。
- 正确配置工作目录和启动命令。
- 提供健康检查接口。
- 让进程能够接收 SIGTERM。

### 22.5 Nginx 反向代理与 SSE

Nginx 在生产环境主要承担两个职责：

1. 提供前端静态资源。
2. 将 API 请求转发给后端服务。

典型路由：

```text
/          → Frontend
/api/*     → API
/health    → API Health
```

#### 22.5.1 React SPA 路由处理

React SPA 需要配置 fallback：

```nginx
location / {
    try_files $uri $uri/ /index.html;
}
```

否则用户直接访问 `/agents/runs/123` 可能返回 404，因为该路径并不存在对应的静态文件。

#### 22.5.2 API 反向代理

```nginx
location /api/ {
    proxy_pass http://api:8000;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

还需要正确配置可信代理来源，避免错误信任客户端伪造的转发头。

#### 22.5.3 SSE 长连接

Agent Run 使用 SSE 向前端持续推送事件，Nginx 必须特别处理：

```nginx
location /api/v1/agent-runs/ {
    proxy_pass http://api:8000;
    proxy_buffering off;
    proxy_read_timeout 3600s;
}
```

关键点：

- 关闭 SSE 响应缓冲。
- 合理设置读取超时。
- 保持连接能够持续传输事件。
- 配合前端断线重连机制。
- 服务端需要正确处理 Last-Event-ID 或项目定义的事件游标。

SSE 断线后，不能假设所有事件都能自动重新推送。需要依靠持久化 Run Event 和游标恢复机制保证事件可追赶。

### 22.6 Docker Compose 与生产服务编排

Docker Compose 用于描述多个服务之间的关系。

项目需要编排：

- Nginx。
- Frontend。
- Backend API。
- Worker。
- PostgreSQL。
- Redis。

例如：

```yaml
services:
  api:
    image: ${BACKEND_IMAGE}
    command: uvicorn app.main:app --host 0.0.0.0 --port 8000
    depends_on:
      postgres:
        condition: service_healthy

  worker:
    image: ${BACKEND_IMAGE}
    command: python -m app.workers.agent_runs
    depends_on:
      postgres:
        condition: service_healthy

  frontend:
    image: ${FRONTEND_IMAGE}

  nginx:
    image: nginx:alpine
    ports:
      - "80:80"
    depends_on:
      - api
      - frontend
```

生产环境还需要配置：

- 持久化 Volume。
- 网络隔离。
- CPU / Memory 限制。
- 容器重启策略。
- 日志输出和轮转。
- 健康检查。
- Secret 注入。

特别注意：

**depends_on 不等于运行期间的依赖保障。**

`condition: service_healthy` 可以等待依赖健康检查通过后再启动服务，但数据库在运行期间仍可能断连。

应用必须具备数据库连接恢复、Redis 异常处理和外部服务超时处理能力。

### 22.7 数据库迁移与版本兼容

数据库迁移是 Agent 发布中最容易被忽略的风险之一。

推荐使用 Expand → Migrate → Contract。

#### 22.7.1 Expand：扩展

- 先增加新字段、新表或兼容结构。
- 新旧版本代码都能正常工作。
- 避免立即删除旧字段或添加不兼容约束。

#### 22.7.2 Migrate：迁移

- 执行数据转换和回填。
- 部署能够兼容旧结构和新结构的代码。
- 验证新字段和历史数据完整性。

#### 22.7.3 Contract：收缩

- 确认旧版本不再使用旧结构。
- 最后删除废弃字段。
- 添加必要的非空约束和索引。

关键原则：

- Alembic Migration 应由独立部署步骤执行。
- 不要让每个 API 或 Worker 实例启动时都执行迁移。
- 多实例部署必须保证迁移只由受控流程执行。
- 生产回滚不能盲目执行 downgrade。
- 优先保证数据库变更向前兼容。

数据库迁移和应用发布是两个独立但相互关联的操作。

### 22.8 Agent Worker 的安全发布

Agent Worker 与普通无状态 Web 服务不同。

发布时需要考虑：

- 正在执行的 Run。
- Worker 租约与心跳。
- 任务超时与过期回收。
- Checkpoint 恢复。
- Run Event 持久化。
- Tool 调用副作用。
- 重试与幂等。

推荐发布流程：

1. 新 Worker 启动并通过就绪检查。
2. 旧 Worker 停止领取新任务。
3. 旧 Worker 处理当前任务，或按系统恢复机制释放任务。
4. 超过优雅退出期限后，允许未完成任务进入可恢复状态。
5. 新 Worker 接管可恢复任务。
6. 验证 Run、Event 和业务状态一致。

不能简单地杀掉旧 Worker，然后假设所有任务都会自动安全恢复。

对于退款、支付、换货等有副作用的操作，必须依靠：

- 幂等键。
- 业务状态约束。
- 数据库事务。
- 审批状态校验。
- 副作用执行记录。

防止重复执行。

#### 22.8.1 API 扩容与 Worker 扩容

API 和 Worker 应独立考虑扩容。

API 扩容主要考虑：

- HTTP 请求并发。
- 数据库连接池。
- SSE 长连接数量。
- 内存与 CPU。

Worker 扩容主要考虑：

- Run 并发量。
- 数据库连接池。
- 模型 API 限流。
- Tool 并发安全。
- 租约和任务领取策略。

Worker 数量不是越多越好，必须避免数据库连接耗尽和模型调用超限。

### 22.9 健康检查、优雅退出与发布验证

#### 22.9.1 健康检查

健康检查应区分：

| 类型 | 作用 |
|---|---|
| Liveness | 进程是否仍然存活 |
| Readiness | 服务是否已经具备接收流量的条件 |
| Dependency Health | 数据库、Redis 等依赖是否正常 |

Readiness 可以检查数据库连接、关键依赖和服务初始化状态，但不应执行真实退款等有副作用的操作。

Worker 还需要检查：

- 进程是否存活。
- 心跳是否正常。
- 是否处于可接收新任务的状态。

#### 22.9.2 优雅退出

容器停止时通常会先发送 SIGTERM。

API 需要：

- 停止接收新请求。
- 等待正在处理的请求完成。
- 关闭数据库连接池。
- 关闭 Redis 和其他客户端。
- 关闭 OpenTelemetry Provider。

Worker 需要：

- 停止领取新任务。
- 正确处理当前 Run。
- 对无法完成的任务释放租约或保留可恢复状态。
- 更新 Worker 心跳。
- 关闭数据库连接池和其他资源。

Docker 的 `stop_grace_period` 应足够覆盖合理的关闭时间。

优雅退出不能依赖无限等待。超过宽限时间仍可能被强制终止，因此 Worker 必须具备崩溃恢复能力。

#### 22.9.3 发布验证

一次完整发布不等于容器启动成功。

至少需要验证：

1. API 健康检查成功。
2. Worker 健康检查成功。
3. 前端页面可以正常访问。
4. Nginx API 代理正常。
5. PostgreSQL 迁移版本正确。
6. Redis 连接正常。
7. 登录和权限验证正常。
8. Agent Run 能正常创建和执行。
9. SSE 能持续推送事件。
10. Checkpoint 恢复正常。
11. 审批、退款等关键业务流程正常。
12. Trace、Metrics、Logs 正常产生。

Readiness 不应通过真实退款等有副作用的业务操作来验证。

### 22.10 生产环境配置与 Secret 管理

生产配置应该与代码分离。

典型配置包括：

- 数据库连接地址。
- Redis 地址。
- 模型 API Key。
- LangSmith API Key。
- JWT Secret。
- CORS 白名单。
- Worker 并发参数。
- 日志级别。
- 评估数据库白名单。

安全原则：

- Secret 通过部署平台的 Secret 管理机制注入。
- 不写入 Git。
- 不写入 Docker 镜像。
- 不暴露给前端。
- 日志、异常和 Trace 必须脱敏。
- 开发、测试、生产环境使用独立配置。
- 最小权限和定期轮换。
- 配置变更应可审计。

`.env.example` 只保存变量名称和非敏感示例值，不保存真实生产密钥。

### 22.11 项目级可观测性与生产监控

生产环境需要能够回答：

- 哪个 Run 失败了？
- 失败发生在哪个 Node？
- 哪次 Tool 调用失败？
- 使用了哪个模型？
- Token 和耗时是多少？
- 是否发生了重试？
- 是否进入人工审批？
- Worker 是否发生租约过期？
- 是否发生 Checkpoint 恢复？
- 是否产生了业务副作用？

核心关联标识：

| 标识 | 用途 |
|---|---|
| request_id | HTTP 请求关联 |
| run_id | Agent 执行实例 |
| trace_id | 完整调用链追踪 |
| tenant_id | 租户隔离与问题定位 |
| attempt | 执行尝试次数 |
| tool_execution_id | 工具调用定位 |
| approval_id | 人工审批关联 |
| business_id | 业务对象关联 |

建议形成以下可观测性链路：

业务请求 → API → Run → Worker → Node → Model / Tool → Event → 数据库 → Trace。

日志、指标和 Trace 各有职责：

- Logs：具体发生了什么。
- Metrics：系统整体运行状况如何。
- Traces：一次请求经过了哪些服务和步骤。

生产监控重点：

- API 错误率与延迟。
- Worker 任务积压和任务耗时。
- Run 成功率、失败率和恢复率。
- 模型调用耗时、Token 和成本。
- Tool 调用成功率。
- SSE 连接与重连情况。
- 数据库连接池和慢查询。
- 人工审批等待时间。

注意：Trace 是观测数据，不是业务事实来源。Run 状态、审批结果和资金状态仍以业务数据库及领域服务为准。

### 22.12 发布、故障处理与回滚

一次完整发布：

```text
Build
  ↓
Test
  ↓
Push Image
  ↓
Backup
  ↓
Migration
  ↓
Deploy
  ↓
Health Check
  ↓
Business Verification
  ↓
Success / Rollback
```

每次发布应保留：

- Commit SHA。
- 镜像 Digest。
- 数据库 Migration 版本。
- 部署时间。
- 测试结果。
- 回滚目标版本。

#### 22.12.1 应用回滚

应用回滚通常是重新部署上一个经过验证的镜像版本。

例如：

```text
Current:
backend:commit-B

Rollback:
backend:commit-A
```

但数据库迁移不能简单地和应用镜像一起回滚。

原因：

- 新版本可能已经写入新字段。
- 新字段可能被新业务数据依赖。
- downgrade 可能丢失数据。
- 旧版本代码可能无法兼容已收紧的数据库约束。

因此需要优先设计向前兼容迁移。

如果数据库结构已经不兼容旧版本，应先通过向前修复恢复兼容，而不是盲目 downgrade。

#### 22.12.2 故障处理顺序

出现故障时：

1. 停止继续发布。
2. 判断是应用、数据库还是基础设施问题。
3. 检查未完成 Run 和业务副作用。
4. 必要时回滚应用制品。
5. 检查数据库结构是否仍兼容旧版本。
6. 恢复服务后执行冒烟测试。
7. 验证 Run、Event、Checkpoint 和业务状态一致。

### 22.13 总结：Agent 生产部署的核心原则

1. CI 保证代码质量，CD 保证发布流程可控。
2. 前端通过多阶段构建生成静态资源。
3. API 与 Worker 使用独立运行模式。
4. Nginx 负责静态资源、API 代理和 SSE 长连接。
5. Docker Compose 负责服务编排。
6. 数据库迁移必须独立、受控且考虑版本兼容。
7. Worker 发布必须考虑任务生命周期和恢复。
8. 有副作用的业务操作必须具备幂等保护。
9. Secret 与运行配置必须和代码分离。
10. 健康检查必须区分存活和就绪。
11. 优雅退出必须和任务恢复机制配合。
12. 应用回滚不能忽略数据库兼容性。
13. 日志、指标、Trace 必须能够通过 Run ID 等标识关联。

**最终目标：让 Agent 系统不仅能在开发环境运行，还能在生产环境安全发布、持续运行、定位问题并恢复故障。**

 ## 8.23 项目最终验收标准

### 8.23.1 最终验收目标与原则

8.23 是整个 Agent 企业级项目的最终验收章节。

目标不是继续增加业务功能，而是验证此前完成的各个模块能否组成一个可靠、可恢复、可观测、可交付的完整系统。

最终验收遵循以下原则：

1. **端到端优先**：以真实业务链路为核心，不以孤立的单元测试代替系统验收。
2. **安全优先**：权限、租户隔离、审批和审计必须在后端强制执行。
3. **状态一致**：数据库、Run、事件、审批、业务副作用和审计记录必须保持一致。
4. **故障可恢复**：Worker 崩溃、SSE 断连、服务重启不能造成不可控的状态丢失或重复副作用。
5. **过程可观测**：一次业务执行能够关联到 Trace、Span、指标和结构化日志。
6. **交付可验证**：CI、镜像发布、部署和回滚必须分别明确验证范围。

验收结果必须区分：

- 已实现且有自动化测试证据。
- 已实现且有 CI 执行证据。
- 需要真实环境验证。
- 因外部条件暂时无法验证。

不能将尚未执行的生产部署或云端验证描述为已经通过。

### 8.23.2 浏览器业务与身份租户隔离

从真实浏览器验证用户核心操作：

- 用户能够登录。
- 用户能够创建、查询和操作工单。
- 用户能够发起 Agent 对话。
- Agent 能够关联正确的工单、用户和租户。
- 不同角色只能执行授权范围内的操作。

重点验证租户隔离。

不能只验证工单 API，还需要覆盖：

- 工单。
- Agent Run。
- Run Event。
- 人工审批。
- RAG 知识库和检索结果。
- 审计记录。

安全验收不能依赖前端隐藏按钮或传入的 tenant_id。

必须验证后端根据可信身份上下文确定租户，并拒绝跨租户访问。

### 8.23.3 Agent 工具调用与 RAG 知识库

验证 Agent 能够根据用户意图调用正确的业务工具。

重点覆盖：

- 订单查询。
- 物流查询。
- 工具参数校验。
- 工具权限控制。
- 工具异常和超时语义。
- 工具执行结果返回给 Agent。

RAG 验收不能只检查模型回答是否正确。

还需要验证：

1. 检索结果是否来自真实知识库。
2. 答案是否具有有效来源引用。
3. 检索是否执行租户和权限过滤。
4. 无相关知识时是否能够拒绝编造。
5. 文档更新、失效和删除后，检索结果是否符合预期。

最终目标是：Agent 的业务回答和工具调用都能追溯到可信的数据来源。

### 8.23.4 Agent Run、SSE、恢复与执行轨迹

验证 Agent Run 能够脱离 HTTP 请求独立运行。

重点检查：

- HTTP 请求结束后，Run 仍能继续执行。
- Worker 崩溃后能够按设计恢复。
- Checkpoint 能够支持恢复执行。
- 恢复过程中不会重复产生不可逆业务副作用。
- 过期 Worker 不能继续写入状态。
- Run Event 能够持久化并按顺序读取。

SSE 验收重点：

- 正常事件推送。
- 连接中断。
- Last-Event-ID 重连。
- 历史事件补齐。
- 事件顺序。
- 重复事件去重。
- 终态事件处理。

执行轨迹控制台应能展示完整的 Run 生命周期，包括工具调用、模型执行、审批等待、失败、恢复和结束等过程。

### 8.23.5 人工审批、退款与审计

退款是高风险业务，必须验证完整的状态流转。

重点检查：

1. 未授权用户不能审批。
2. Agent 不能绕过人工审批直接退款。
3. 审批状态机能够拒绝非法状态转换。
4. 并发审批不会造成状态冲突。
5. 重复请求不会产生重复退款副作用。
6. 审批结果与 Run 状态保持一致。
7. 退款业务记录与审计记录能够关联。

验收时必须核对：

- Approval。
- Run。
- 业务订单或退款记录。
- AuditLog。

不能只凭前端提示或 Agent 回复判断审批成功。

### 8.23.6 Agent 评估与项目级可观测性

#### Agent 评估

验证：

- Dataset 能够管理评估样本。
- Baseline 能够提供基准结果。
- Experiment 能够隔离不同 Prompt 和 Model 配置。
- 指标版本和数据集版本能够正确比较。
- 评估结果能够用于回归判断。

#### LangSmith Trace

在启用追踪的环境中，验证业务 Run 与 LangSmith Trace 的关联能力。

需要区分本地代码和配置验证，与真实云端 Trace 上传验证。

此前 LangSmith 云端验证受到 429 配额限制，不能将其描述为已经完成真实云端验收。外部条件解除后需要补充验证。

#### 项目级可观测性

验证 Grafana 能够查看 API 和 Worker 指标。

验证 OpenTelemetry 能够关联跨服务执行链路：

- API。
- Worker。
- 数据库。
- 业务工具。

结合 Trace、Span、指标和结构化日志，能够定位一次跨服务执行故障。

同时检查：

- 日志敏感字段脱敏。
- Trace 上下文传递。
- Worker 恢复后的 Trace 关联。
- OTel Collector 不可用时业务仍能正常执行。

### 8.23.7 CI/CD、部署与回滚

#### CI 验收

验证 GitHub Actions 覆盖：

- 后端 Ruff 和 pytest。
- 数据库迁移。
- 前端测试、Lint 和 Build。
- Docker 镜像构建。
- Trivy 镜像扫描。
- Compose 配置检查。
- 镜像安全审计。

数据库迁移必须覆盖空数据库和已有数据库两种情况。

#### 镜像发布

验证：

- 镜像能够成功构建。
- 镜像能够发布到 GHCR。
- 使用不可变 SHA Tag。
- 发布流程具备正确的分支、事件和仓库身份门控。

#### 部署与回滚

验证部署流程具备：

- 测试环境发布能力。
- 生产环境人工审批。
- 部署前配置校验。
- 失败时阻止继续发布。
- 应用版本回退路径。
- 数据库迁移兼容策略。

需要特别区分：

CI/CD 实现通过、镜像发布通过、真实环境部署通过，是三个不同的验收结论。

当前项目已经验证 CI 和镜像发布，但真实生产部署、线上浏览器 Smoke Test 和真实应用回滚仍需要环境级验证，不能提前宣称完成。

### 8.23.8 最终验收矩阵与证据清单

最终验收以以下矩阵组织：

| 验收领域 | 核心证据 | 重点风险 |
|---|---|---|
| 浏览器业务 | 真实业务 E2E | 核心流程断裂 |
| 身份与租户 | 跨角色、跨租户测试 | 越权访问 |
| Agent 工具 | 工具调用集成测试 | 错误调用或越权 |
| RAG | 检索与引用测试 | 无来源回答、越权检索 |
| Run 与恢复 | Worker 崩溃恢复测试 | 状态丢失、重复副作用 |
| SSE | 断连重连测试 | 事件丢失、乱序 |
| 审批与审计 | 完整业务链路测试 | 绕过审批、记录不一致 |
| Agent 评估 | Dataset、Baseline、Experiment | 回归不可比较 |
| 可观测性 | Trace、指标、日志 | 故障无法定位 |
| CI/CD | Actions、镜像发布记录 | 不安全发布 |
| 部署回滚 | 真实环境验证 | 无法恢复版本 |

每项最终结论必须具备可核查证据，例如：

- 测试文件与测试结果。
- GitHub Actions Run。
- 数据库迁移结果。
- Docker 镜像扫描报告。
- 真实浏览器操作结果。
- Trace 和 Grafana 截图或记录。
- 部署与回滚记录。

对于没有执行的项目，明确标记为未验证，不得用代码存在或配置正确替代真实环境证据。

### 8.23.9 最终验收结论

一个企业级 Agent 项目真正完成，不是因为所有模块都写完了，而是因为系统能够证明：

1. 用户能够安全地完成真实业务操作。
2. Agent 能够正确使用业务工具和知识库。
3. Run 能够独立执行、恢复和回放。
4. 高风险业务受到授权和人工审批约束。
5. 整个执行过程能够审计和追踪。
6. 评估体系能够持续发现质量退化。
7. CI/CD 能够安全交付，并具备回滚能力。

**最终验收的核心标准：不是证明代码存在，而是证明整个系统在正常、异常和恢复场景下都符合预期。**

## 项目复盘一：企业级 Agent 整体架构

### 1.1 系统整体架构

本项目采用前后端分离、异步任务执行、事件驱动通信的架构。

核心链路：

```text
用户
 │
 ▼
React 前端
 │ HTTP
 ▼
FastAPI API
 │
 ├── 身份认证与租户隔离
 ├── 创建 Agent Run
 └── 持久化任务
       │
       ▼
   PostgreSQL
       │
       ▼
   Redis / Worker 调度
       │
       ▼
   Agent Run Worker
       │
       ├── LangGraph
       ├── LLM
       ├── Business Tools
       ├── RAG
       ├── Checkpoint
       └── Human Approval
       │
       ▼
   Run Event 持久化
       │
       ▼
   SSE
       │
       ▼
   React 执行轨迹页面
```

核心设计思想：

- HTTP 负责接收请求和创建任务。
- Worker 负责长时间运行的 Agent 执行。
- PostgreSQL 负责持久化业务数据、Run 和事件。
- LangGraph 负责组织 Agent 工作流。
- Checkpoint 负责执行状态保存与恢复。
- SSE 负责向前端实时传输执行事件。

### 1.2 为什么采用异步 Run + Worker

Agent 执行具有不确定性：

- LLM 响应时间不确定。
- 工具调用可能涉及外部服务。
- RAG 检索和多步骤推理可能耗时。
- 人工审批可能等待数分钟甚至数小时。
- 网络断开不代表后台任务应该终止。

因此，不能把完整 Agent 流程绑定在一个 HTTP 请求生命周期内。

正确做法：

1. API 接收请求。
2. 创建并持久化 Run。
3. 返回 Run ID。
4. Worker 异步获取任务。
5. Worker 执行 Agent。
6. 前端通过 Run ID 查询状态并订阅事件。

**核心原则：请求生命周期与任务生命周期解耦。**

### 1.3 Run 与 Worker 的职责边界

Run 是一次 Agent 执行任务的持久化业务实体。

Worker 是执行 Run 的后台运行载体。

两者不能混为一谈。

| Run | Worker |
|---|---|
| 表示任务 | 执行任务 |
| 有唯一 ID | 可以被不同 Worker 进程执行 |
| 持久化状态 | 管理执行过程 |
| 支持查询和审计 | 处理任务和异常 |
| 不依赖单个进程存活 | 进程可能重启 |

Run 创建成功但 Worker 尚未执行时，Run 应处于排队或待执行状态。

先持久化 Run 的意义：

- 用户可以立即获得任务 ID。
- 后台调度可以独立进行。
- Worker 崩溃后仍然可以追踪任务。
- 可以实现超时、重试、恢复和审计。

### 1.4 Run Event 与 SSE 的职责边界

两者解决不同的问题。

**Run Event：可靠事件记录。**

负责：

- 持久化执行轨迹。
- 支持历史事件查询。
- 支持断线后的事件补发。
- 支持执行过程审计。
- 支持前端重新构建时间线。

**SSE：实时事件传输。**

负责：

- 将新事件推送给浏览器。
- 减少前端轮询。
- 支持持续接收执行进度。
- 配合事件 ID 实现断线重连。

两者关系：

```text
Worker
  │
  ▼
Run Event
  │
  ├── PostgreSQL 持久化
  │
  └── SSE 推送
          │
          ▼
       React UI
```

**核心原则：事件持久化是可靠性的基础，SSE 是实时传输通道。**

不能把 SSE 连接本身当作事件存储。

### 1.5 Checkpoint 与人工审批

人工审批不是简单地暂停一个 HTTP 请求。

它是 Agent 工作流中的一个可持久化中断点。

典型过程：

```text
Agent 执行
   │
   ▼
需要退款
   │
   ▼
进入人工审批
   │
   ▼
保存 Checkpoint
   │
   ▼
等待人工决定
   │
   ▼
审批通过
   │
   ▼
恢复 LangGraph
   │
   ▼
继续后续节点
```

Checkpoint 的价值：

- 保存工作流状态。
- 支持中断后恢复。
- 避免从头执行。
- 保留执行上下文。
- 支持人工介入后的继续执行。

注意：Checkpoint 不等于业务数据库，也不能替代订单、退款、审批等业务实体的持久化。

### 1.6 企业级 Agent 架构的核心设计原则

1. **任务与请求解耦**：长任务不能依赖 HTTP 请求持续存活。
2. **执行与记录解耦**：Worker 负责执行，Run/Event 负责记录。
3. **传输与存储解耦**：SSE 负责实时推送，数据库负责可靠存储。
4. **流程与状态解耦**：LangGraph 负责工作流，Checkpoint 负责恢复状态。
5. **Agent 与业务边界隔离**：Agent 通过受控工具操作业务系统，不能绕过业务规则直接修改核心数据。
6. **自动执行与人工决策分离**：高风险操作必须通过审批机制。
7. **故障与任务生命周期解耦**：单个进程或连接失败，不应该直接导致任务记录丢失。

### 1.7 本节最终结论

企业级 Agent 不只是一个 LLM 调用接口，而是一套完整的异步任务执行系统。

真正重要的不是模型能否回答问题，而是：

- 任务能否可靠创建和执行？
- 过程能否追踪？
- 断线能否恢复？
- 人工审批能否介入？
- 业务操作能否保证安全？
- 故障发生后能否审计和恢复？

这才是企业级 Agent 与简单 AI Chat Demo 的核心区别。

## 项目复盘二：核心技术选型与设计决策

### 2.1 为什么选择 LangGraph

普通 Python 函数串联也能实现简单 Agent，但当工作流涉及复杂状态和长时间执行时，手动编排会越来越复杂。

本项目选择 LangGraph，主要因为它提供：

- **Graph 工作流**：通过节点和边组织执行流程。
- **条件路由**：根据执行结果决定下一步。
- **循环执行**：支持多轮工具调用和迭代。
- **State 管理**：在节点之间传递共享执行状态。
- **Interrupt**：在需要人工介入时暂停流程。
- **Checkpoint**：持久化工作流状态，支持恢复执行。

例如：

```text
理解问题
   ↓
查询订单
   ↓
判断售后类型
   ↓
检索知识库
   ↓
生成处理方案
   ↓
条件路由
   ├── 普通问题 → 返回结果
   └── 退款申请 → 人工审批
                    ↓
                 恢复执行
                    ↓
                 退款工具
```

**核心设计决策：**

LangGraph 管理 Agent 工作流，不负责替代整个后端系统。

FastAPI 负责 API，PostgreSQL 负责业务数据和持久化，Worker 负责后台执行，LangGraph 负责 Agent 流程编排。

### 2.2 为什么选择 PostgreSQL + Redis

两者承担不同职责。

| 组件 | 核心职责 |
|---|---|
| PostgreSQL | 业务数据、Run、Run Event、审批、审计、事务 |
| Redis | 缓存、任务协调、队列或调度辅助 |

PostgreSQL 的优势：

- 关系数据建模。
- ACID 事务。
- 复杂 SQL 查询。
- 外键和唯一约束。
- 可靠的数据持久化。
- pgvector 向量检索。

Redis 的优势：

- 高性能内存访问。
- 适合缓存。
- 适合任务协调。
- 支持多种数据结构。
- 可以作为队列和调度基础设施的一部分。

**为什么不只使用 Redis？**

企业业务需要事务、关系约束、复杂查询和长期可靠的数据记录。

Redis 可以持久化，但不能因此直接替代关系型业务数据库。

**核心原则：根据数据一致性要求和访问模式选择存储，而不是简单比较性能。**

### 2.3 为什么需要 Outbox Pattern

这是企业级异步系统中非常重要的设计。

假设 API 同时需要完成：

1. PostgreSQL 创建 Agent Run。
2. Redis 发布任务通知。

这两个操作分别属于不同系统，无法天然处于同一个数据库事务中。

可能发生：

```text
PostgreSQL 事务提交成功
        │
        ▼
Run 创建成功
        │
        ▼
Redis 发布失败
        │
        ▼
Run 存在，但 Worker 没收到任务
```

这就是数据库写入与消息投递之间的一致性问题。

**Outbox Pattern 的解决方式：**

在同一个 PostgreSQL 事务中：

1. 创建业务 Run。
2. 创建 Outbox 记录。
3. 提交事务。

之后由 Outbox Worker：

1. 扫描待投递记录。
2. 发布任务消息。
3. 成功后更新投递状态。
4. 失败则按策略重试。

```text
API
 │
 ▼
PostgreSQL Transaction
 ├── Agent Run
 └── Outbox Event
        │
        ▼
   Outbox Worker
        │
        ▼
      Redis
        │
        ▼
    Agent Worker
```

这样保证：

- Run 创建成功，Outbox 记录一定存在。
- 发布失败后可以重新投递。
- 不会因为进程在两个操作之间崩溃而永久丢失调度意图。

需要注意：

**Outbox 不代表消息只会投递一次。**

消息可能重复投递，因此消费者仍然需要幂等处理。

### 2.4 为什么选择 RAG

假设知识库包含 10 万条售后政策、商品说明和物流规则。

如果每次请求都把全部知识拼接进 Prompt，会产生：

- Token 成本过高。
- 上下文长度超限。
- 无关信息干扰模型。
- 检索效率低。
- 知识更新成本高。

RAG（Retrieval-Augmented Generation，检索增强生成）的核心思想：

**先检索相关知识，再让模型基于检索结果生成回答。**

典型流程：

```text
用户问题
   │
   ▼
Embedding
   │
   ▼
向量检索
   │
   ▼
相关知识片段
   │
   ▼
构造 Prompt
   │
   ▼
LLM 生成回答
```

本项目中，RAG 主要解决：

- 售后政策查询。
- 商品知识查询。
- 物流规则查询。
- 基于知识库生成处理建议。

需要注意：

RAG 不等于模型训练，也不保证检索结果一定正确。

检索质量仍然取决于文档切分、Embedding、召回策略、重排、权限过滤和评测体系。

### 2.5 为什么拆分不同 Worker

如果所有后台任务都由一个 Worker 负责，会产生资源和故障耦合。

例如：

- Agent Run 可能涉及长时间 LLM 调用。
- Knowledge Worker 可能执行文档解析和向量化。
- Outbox Worker 需要持续投递消息。
- After-sales Worker 负责业务异步任务。

这些任务的特点不同：

| 任务类型 | 主要特点 |
|---|---|
| Agent Run | 执行时间长、外部调用多 |
| Knowledge | 文档处理、Embedding、向量写入 |
| Outbox | 高频短任务、投递重试 |
| After-sales | 业务状态流转、外部系统交互 |

拆分 Worker 的价值：

1. **资源隔离**：避免某类任务占满全部执行资源。
2. **独立扩缩容**：根据任务量调整不同 Worker 数量。
3. **故障隔离**：某类任务异常不必拖垮其他任务。
4. **并发控制**：不同任务使用不同并发策略。
5. **独立部署**：不同任务可以独立升级和维护。

但拆分 Worker 不代表自动获得 exactly-once 执行语义。

仍然需要：

- 幂等设计。
- 任务状态管理。
- 重试策略。
- 超时控制。
- 死信或失败任务处理。
- 资源生命周期管理。

### 2.6 五个核心技术选型总结

| 技术 | 解决的核心问题 |
|---|---|
| LangGraph | 复杂 Agent 工作流编排 |
| PostgreSQL | 业务数据、事务和可靠持久化 |
| Redis | 缓存、协调和任务调度 |
| Outbox | 数据库事务与异步消息投递一致性 |
| RAG | 大规模知识的按需检索 |
| 多 Worker | 任务隔离、独立扩缩容和故障隔离 |

### 2.7 本节最终结论

企业级技术选型不是为了追求技术栈丰富，而是针对系统问题选择合适的边界和机制。

设计时应该先问：

1. 需要解决什么问题？
2. 简单方案为什么不够？
3. 新方案引入了什么复杂度？
4. 如何保证失败情况下仍然正确？
5. 如何通过测试证明设计有效？

**真正的架构能力，不是知道用了什么技术，而是能够解释为什么使用它，以及不用它会出现什么问题。**

## 项目复盘三：企业级 Agent 的关键技术难点

### 3.1 幂等与重复执行

企业级异步系统通常不能假设任务只执行一次。

可能发生：

- Redis 重复投递。
- Worker 执行超时后重新消费。
- Worker 执行成功，但记录状态前崩溃。
- API 因网络问题收到重复请求。
- 用户重复点击提交。

因此，需要区分两个概念：

**任务执行次数不等于业务操作次数。**

例如，同一个退款任务可能被 Worker 执行多次，但最终只能产生一次有效退款。

常见幂等机制：

| 机制 | 解决的问题 |
|---|---|
| Run ID | 标识一次 Agent 执行 |
| API Idempotency Key | 防止客户端重复创建业务请求 |
| 业务幂等键 | 防止同一业务操作重复生效 |
| 数据库唯一约束 | 从数据层阻止重复记录 |
| 条件更新 | 防止非法状态重复转换 |
| 外部接口幂等键 | 防止第三方重复执行副作用 |

例如：

```sql
UPDATE refunds
SET status = 'PROCESSING'
WHERE id = :refund_id
  AND status = 'PENDING';
```

必须检查受影响行数，不能仅凭 SQL 没报错就认为操作成功。

**核心原则：幂等必须落在产生业务副作用的边界，不能只依赖消息队列或前端防重复。**

### 3.2 数据库事务边界

事务的作用是保证一组数据库操作的一致性。

例如退款业务：

```text
BEGIN
  更新订单售后状态
  创建退款记录
  写入审计记录
  写入业务事件
COMMIT
```

如果其中任何一个关键数据库操作失败，应整体回滚。

但要注意：

**数据库事务不应该覆盖整个 Agent 执行生命周期。**

错误做法：

```text
BEGIN
  调用 LLM
  查询物流接口
  等待人工审批
  调用支付接口
  更新订单
COMMIT
```

这样会造成：

- 数据库连接长期占用。
- 锁持有时间过长。
- 事务超时。
- 并发性能下降。
- 外部服务异常影响数据库事务。

正确做法是：

- 将必须保持一致的数据库写入放在一个短事务中。
- 外部 API 调用放在事务之外。
- 外部操作通过幂等键、状态机、Outbox、补偿或对账保证一致性。

### 3.3 并发竞争与状态机

多个请求同时修改同一业务实体时，必须防止状态冲突。

例如人工审批：

```text
WAITING_APPROVAL
       │
       ├── APPROVED
       │
       └── REJECTED
```

这两个终态只能有一个生效。

不能只在 Python 中判断：

```python
if approval.status == "WAITING_APPROVAL":
    approval.status = "APPROVED"
```

因为两个请求可能同时读取到旧状态。

应该将状态判断和更新合并为数据库原子操作：

```sql
UPDATE approvals
SET status = 'APPROVED'
WHERE id = :approval_id
  AND status = 'WAITING_APPROVAL';
```

然后检查受影响行数：

- 1 行：本次状态转换成功。
- 0 行：记录不存在、状态已变化或操作不符合条件。

必要时可以使用：

- 乐观锁（version）。
- `SELECT ... FOR UPDATE`。
- 唯一约束。
- 数据库事务。

**核心原则：并发正确性必须由数据库原子操作保证，不能依赖前端控制或 Python 内存判断。**

### 3.4 多租户数据隔离

企业级 SaaS 系统必须保证不同租户之间的数据隔离。

典型风险：

用户知道其他租户的订单 ID，通过修改请求参数访问其他租户的数据。

正确设计：

```text
用户请求
   │
   ▼
服务端认证
   │
   ▼
获取可信 tenant_id
   │
   ▼
权限检查
   │
   ▼
带租户条件查询
   │
   ▼
返回授权范围内的数据
```

例如：

```sql
SELECT *
FROM orders
WHERE id = :order_id
  AND tenant_id = :authenticated_tenant_id;
```

不能直接信任客户端传入的 `tenant_id`。

需要注意，租户隔离不只是订单查询，还必须覆盖：

- Agent Run。
- Run Event。
- SSE 订阅。
- 审批记录。
- RAG 文档与检索结果。
- 工具调用。
- 审计日志。
- 后台 Worker 任务。

**核心原则：租户身份来自可信认证上下文，数据范围约束必须落实到服务端每条访问路径。**

### 3.5 故障恢复与重试

企业级系统必须考虑不确定的失败。

典型场景：

```text
Worker
  │
  ▼
调用物流接口
  │
  ▼
第三方处理成功
  │
  ▼
Worker 崩溃
  │
  ▼
本地没有记录成功状态
```

此时系统无法仅凭本地状态判断外部操作是否成功。

如果直接重试，可能重复产生副作用。

正确处理方式：

1. 使用稳定的业务幂等键。
2. 调用外部接口时传递幂等键。
3. 崩溃恢复后先查询外部业务状态。
4. 根据查询结果决定继续、重试或人工介入。
5. 对无法确定的结果进行对账。

常见故障恢复机制：

| 机制 | 作用 |
|---|---|
| Retry | 临时故障重试 |
| Exponential Backoff | 逐渐延长重试间隔 |
| Timeout | 限制任务等待时间 |
| Idempotency | 避免重复副作用 |
| Checkpoint | 恢复工作流状态 |
| Reconciliation | 对账并修复状态不一致 |
| Dead Letter | 隔离持续失败任务 |

**核心原则：重试解决暂时失败，幂等解决重复副作用，对账解决状态不确定。**

### 3.6 权限、安全与审计

LLM 不是安全边界。

不能因为 Prompt 写了：

```text
退款金额超过自动处理额度时，不允许执行退款。
```

就认为系统安全。

模型可能误判、输出错误或受到提示注入影响。

正确的安全边界应该放在服务端工具执行层：

```text
Agent 请求调用退款工具
       │
       ▼
服务端身份认证
       │
       ▼
租户权限检查
       │
       ▼
业务规则检查
       │
       ▼
审批状态检查
       │
       ▼
幂等性检查
       │
       ▼
执行退款操作
       │
       ▼
记录审计
```

必须明确：

- Agent 可以提出操作建议。
- Agent 可以请求调用工具。
- 服务端负责最终权限判断。
- 高风险操作需要人工审批。
- 工具执行后必须留下审计证据。

审计记录应尽可能包含：

- 操作者身份。
- 租户身份。
- 业务对象。
- 操作类型。
- 操作结果。
- 关联 Run。
- 审批信息。
- 时间和必要的追踪信息。

### 3.7 六个工程问题的统一总结

| 工程问题 | 核心解决机制 |
|---|---|
| 重复执行 | 幂等键、唯一约束 |
| 数据不一致 | 短事务、Outbox |
| 并发冲突 | 条件更新、乐观锁 |
| 租户越权 | 服务端身份与数据范围约束 |
| 故障恢复 | 重试、Checkpoint、对账 |
| 非法操作 | 服务端权限校验、审批、审计 |

### 3.8 本节最终结论

企业级 Agent 的难点不是让模型调用更多工具，而是确保工具调用发生在正确的业务边界内。

架构设计必须回答：

1. 同一任务执行多次怎么办？
2. 多个请求同时修改数据怎么办？
3. 外部服务成功但本地失败怎么办？
4. Worker 崩溃后如何恢复？
5. 不同租户如何隔离？
6. Agent 请求越权操作怎么办？

这些问题决定了系统是否具备真正的企业级可靠性。

## 项目复盘四：真实代码架构与核心调用链

### 4.1 前端提交与后端创建 Run

一次 Agent 请求的入口是前端提交接口，后端负责创建持久化 Run。

核心调用链：

```text
React
  │
  ▼
POST /api/v1/agent/runs
  │
  ▼
FastAPI Router
  │
  ├── 身份认证
  ├── 租户权限检查
  └── Agent Run Service
          │
          ▼
      enqueue_run()
          │
          ├── 创建 AgentRun
          ├── 处理幂等键
          ├── 写入 QUEUED RunEvent
          └── COMMIT
                  │
                  ▼
             HTTP 202
             + Run ID
```

关键职责：

- Router：HTTP 接口、请求参数和认证上下文。
- Service：业务逻辑、状态初始化和事务管理。
- Model：持久化实体。
- Database：保证 Run 和初始事件的一致性。

为什么 Run 和 QUEUED 事件必须在同一事务中？

因为它们属于一次任务创建的完整业务结果。

如果 Run 创建成功，但初始事件写入失败，就会出现任务存在、执行轨迹却不完整的问题。

因此：

**Run 创建与初始事件写入必须具有原子性。**

事务提交后再返回成功，确保其他进程能够读取到已经提交的任务。

### 4.2 Worker 领取任务

Worker 不应该直接无条件查询并执行 QUEUED Run。

多个 Worker 同时工作时，必须避免重复领取。

项目使用 PostgreSQL 行锁：

```sql
SELECT id
FROM agent_runs
WHERE status = 'QUEUED'
ORDER BY created_at, id
FOR UPDATE SKIP LOCKED;
```

核心机制：

- `FOR UPDATE`：锁定被选中的任务行。
- `SKIP LOCKED`：跳过已经被其他事务锁定的任务。
- `UPDATE ... RETURNING`：在领取时完成状态变更并返回任务信息。

领取任务时还会处理：

- 状态转换为 RUNNING。
- attempt 增加。
- execution_token 更新。
- 设置执行 deadline。
- 记录 RUNNING 事件。

这样多个 Worker 可以并发领取不同任务，而不是都处理同一条任务。

**核心原则：任务领取必须是数据库层面的原子操作。**

注意：行锁只保护领取事务，不能在事务提交后继续保护整个 Agent 执行过程。因此还需要租约、执行令牌和状态校验。

### 4.3 Worker 与 LangGraph 的职责分离

本项目将 Agent 工作流与后台任务生命周期分开。

**LangGraph 负责：**

- Agent 节点执行。
- 工具调用。
- 条件路由。
- State 传递。
- 工作流中断与恢复。

**Worker 负责：**

- 领取 Run。
- 建立执行上下文。
- 调用 LangGraph。
- 处理执行结果。
- 更新 Run 状态。
- 处理异常和超时。
- 管理执行租约。

典型链路：

```text
Agent Run Worker
       │
       ▼
run_ticket_agent()
       │
       ▼
LangGraph
       │
       ├── Agent Node
       │
       ├── Tool Node
       │
       ├── Conditional Routing
       │
       └── Interrupt
       │
       ▼
执行结果
       │
       ├── 正常完成 → complete_run()
       │
       ├── 需要审批 → pause_run()
       │
       └── 执行异常 → fail_run()
```

为什么不让 Graph 自己管理 Run 状态？

因为两者属于不同抽象层：

- Graph 管理一次工作流内部如何运行。
- Worker 管理一次后台任务如何执行。
- Run Service 管理任务状态如何持久化和转换。

**核心原则：工作流编排不应该直接承担整个任务调度和生命周期管理。**

### 4.4 Run Event 与 SSE 前后端调用链

执行过程中的事件由后端持久化，再通过 SSE 推送给浏览器。

后端链路：

```text
Worker
  │
  ▼
Run Event Service
  │
  ▼
PostgreSQL
  │
  ▼
SSE Stream Service
  │
  ▼
FastAPI StreamingResponse
  │
  ▼
Browser
```

前端链路：

```text
Run Page
  │
  ▼
runEventStream
  │
  ├── 建立 SSE 连接
  ├── 解析事件
  ├── 校验事件结构
  ├── 校验 run_id
  ├── 根据 seq 更新游标
  ├── 处理断线重连
  └── 更新执行时间线
```

为什么 SSE 授权与流式响应分离？

SSE 是长连接。如果在整个流式响应期间持续持有数据库 Session，会造成连接和资源长期占用。

合理做法：

1. 在开始推流前完成身份认证。
2. 检查 Run 的租户归属和访问权限。
3. 释放认证阶段使用的数据库 Session。
4. 再开始持续读取事件并推送。

这既保证安全，也避免长连接不必要地占用数据库资源。

前端通过事件序号 `seq` 维护接收进度。

断线后重新连接，可以根据最后处理的事件位置请求后续事件。

**核心原则：SSE 负责实时传输，持久化事件和事件序号负责可靠恢复。**

### 4.5 execution_token 与过期执行者隔离

这是项目中非常重要的并发保护设计。

假设：

```text
Worker A 领取 Run
      │
      ▼
execution_token = 10
      │
      ▼
Worker A 执行超时
      │
      ▼
Run 被重新接管
      │
      ▼
Worker B 获得执行权
      │
      ▼
execution_token = 11
      │
      ▼
Worker A 恢复运行
      │
      ▼
尝试写入旧执行结果
```

如果只检查 Run ID，Worker A 和 Worker B 操作的是同一个 Run，无法区分谁拥有当前执行权。

execution_token 用来标识当前有效执行世代。

写入时必须检查：

- Run ID。
- 当前状态。
- execution_token 是否匹配。
- 必要时还要检查租约和执行 deadline。

旧 Worker 的 token 已经过期，因此不能再成功更新当前 Run。

这是一种基于递增令牌的 fencing token 思想。

**核心原则：租约决定执行权的有效期，fencing token 防止过期执行者迟到写回。**

### 4.6 真实代码模块职责总结

| 模块 | 职责 |
|---|---|
| FastAPI Router | 接收请求、认证、参数校验 |
| Agent Run Service | Run 创建、领取、状态转换 |
| Agent Run Worker | 后台执行与生命周期管理 |
| LangGraph | Agent 工作流编排 |
| Run Event Service | 执行事件持久化 |
| SSE Stream Service | 事件读取和流式推送 |
| React Run Page | 展示执行状态和时间线 |
| runEventStream | SSE 连接、解析、重连和游标管理 |

### 4.7 完整调用链

```text
用户提交问题
     │
     ▼
React Run Page
     │
     ▼
FastAPI 创建 Run
     │
     ▼
Run Service
     │
     ├── AgentRun
     └── QUEUED Event
     │
     ▼
PostgreSQL COMMIT
     │
     ▼
返回 Run ID
     │
     ├─────────────────┐
     ▼                 ▼
Worker 领取任务       React 订阅 SSE
     │                 │
     ▼                 │
LangGraph 执行         │
     │                 │
     ├── LLM            │
     ├── Business Tools │
     ├── RAG            │
     └── Approval       │
     │                 │
     ▼                 │
Run Event 持久化       │
     │                 │
     └───────┬─────────┘
             ▼
        SSE 实时推送
             │
             ▼
        React 时间线
             │
             ▼
          任务完成
```

### 4.8 本节最终结论

理解一个企业级 Agent 项目，不能只看 Graph 或 LLM 调用代码。

必须理解完整的职责分层：

- API 负责接入。
- Service 负责业务规则和事务。
- PostgreSQL 负责可靠持久化。
- Worker 负责后台执行。
- LangGraph 负责工作流。
- Run Event 负责执行记录。
- SSE 负责实时传输。
- React 负责交互和可视化。

其中最关键的三个边界：

1. **Run 生命周期与 LangGraph 工作流分离。**
2. **事件持久化与 SSE 传输分离。**
3. **任务领取与任务执行分离。**

能把这三个边界讲清楚，就真正理解了本项目的核心架构。


## 项目复盘五：关键工程设计与技术取舍

### 5.1 租约（Lease）与 Fencing Token

#### 5.1.1 租约解决什么问题？

租约用于限制 Worker 对任务的执行权有效期。

例如：

1. Worker A 领取 Run，获得租约。
2. A 执行过程中发生阻塞。
3. 租约到期，系统允许 Worker B 接管。
4. B 开始执行任务。

租约解决的是：**执行权不能永久被某个 Worker 占有。**

#### 5.1.2 为什么租约还不够？

租约过期不意味着旧 Worker 真正停止。

A 可能只是网络阻塞，恢复后仍然继续执行。

此时可能发生：

- B 已经接管任务。
- A 恢复后继续执行。
- A、B 同时尝试写入执行结果。

这就是旧执行者迟到写回的问题。

#### 5.1.3 Fencing Token 如何解决？

Fencing Token 是单调递增的执行世代标识。

例如：

- Worker A 获得 Token = 10。
- 租约过期。
- Worker B 接管，获得 Token = 11。
- A 恢复，尝试使用 Token = 10 写入。
- 存储层拒绝旧 Token 的写入。

关键不是让旧 Worker 停止，而是让存储层拒绝过期执行者的操作。

**核心区别：**

- Lease：控制执行权的有效期。
- Fencing Token：防止旧执行者在失去执行权后继续写入。

注意：Fencing Token 必须由最终写入资源校验，仅在 Worker 内部比较 Token 不足以解决问题。

### 5.2 SSE 的 seq 与 Last-Event-ID

#### 5.2.1 为什么需要事件序号？

SSE 是实时传输通道，但网络连接不可靠。

例如前端已经收到：

```text
seq = 100
seq = 101
seq = 102
```

随后网络断开，服务端继续产生：

```text
seq = 103
seq = 104
seq = 105
```

如果重连后只推送最新事件，前端就会永久丢失 103、104。

因此需要为持久化事件分配递增序号。

#### 5.2.2 Last-Event-ID 的作用

前端重连时携带最后收到的事件 ID。

服务端根据游标查询：

```sql
SELECT *
FROM run_events
WHERE run_id = :run_id
  AND seq > :last_seq
ORDER BY seq ASC;
```

这样就可以补发断线期间遗漏的事件。

#### 5.2.3 为什么事件必须先持久化？

SSE 只负责实时传输，不应该成为事件的唯一存储。

正确关系：

- Run Event：事件事实来源。
- seq：事件顺序与恢复游标。
- SSE：实时推送通道。
- Last-Event-ID：断线恢复位置。

前端还应考虑重复事件去重，不能假设网络传输天然只发生一次。

**核心结论：SSE 负责实时性，事件持久化负责可靠性。**

### 5.3 人工审批与 Graph 恢复

#### 5.3.1 为什么不能从头重新执行 Graph？

Agent 执行到退款节点时触发人工审批。

如果审批通过后重新运行完整 Graph，可能导致：

- 已经完成的节点再次执行。
- 重复调用外部工具。
- 重复产生业务副作用。
- 已经完成的操作被再次触发。

因此，不能简单地把恢复理解为重新执行整个工作流。

#### 5.3.2 正确的恢复方式

基于 LangGraph Checkpoint 保存的执行状态恢复。

基本流程：

1. Graph 执行到人工审批节点。
2. 保存当前执行状态和 Checkpoint。
3. 等待人工审批。
4. 审批结果持久化。
5. 满足恢复条件后，从对应 Checkpoint 继续执行。

这里需要区分：

- Checkpoint：保存工作流状态。
- 审批记录：保存业务审批事实。
- Run 状态：管理整个执行任务的生命周期。

三者不能互相替代。

#### 5.3.3 恢复仍然需要幂等

Checkpoint 不等于外部副作用的事务快照。

例如支付接口可能已经成功，但 Graph 在保存后续状态之前崩溃。

恢复时仍然需要依赖业务幂等键、外部状态查询等机制，避免重复支付。

**核心结论：Checkpoint 解决工作流恢复，幂等机制解决副作用重复执行。**

### 5.4 Outbox 与消费者幂等

#### 5.4.1 Outbox 解决什么问题？

业务数据库和消息系统通常不能天然共享一个本地事务。

例如创建 Run 时，需要：

- 保存 Run。
- 保存待发布事件。

如果先提交数据库，再发布消息，可能出现数据库成功、消息发布失败。

Outbox 的做法是：

在同一个数据库事务中写入业务数据和 Outbox 记录。

```text
BEGIN

INSERT INTO agent_runs (...);

INSERT INTO outbox_events (...);

COMMIT
```

随后由后台 Worker 扫描 Outbox 并发布消息。

这样避免了业务数据已提交但事件记录完全丢失的问题。

#### 5.4.2 为什么仍然可能重复投递？

考虑以下过程：

1. Outbox Worker 发布消息成功。
2. 消息系统已经接收消息。
3. Worker 在更新 Outbox 状态前崩溃。
4. Worker 恢复后再次发布消息。

同一条消息可能被投递多次。

因此 Outbox 通常提供的是可靠的至少一次投递能力，而不是天然的恰好一次消费。

#### 5.4.3 消费者如何处理？

消费者需要幂等：

- 使用稳定的 event_id。
- 建立消费记录或唯一约束。
- 将消费记录与业务写入放在同一个数据库事务中。
- 重复收到相同事件时不重复产生业务效果。

**核心结论：Outbox 解决可靠投递，消费者幂等解决重复消费。**

### 5.5 强一致与最终一致

#### 5.5.1 哪些操作需要强一致？

涉及核心业务状态和不可逆业务决策时，需要强一致的原子约束。

例如：

- 审批不能同时通过和拒绝。
- 同一退款不能重复成功。
- Run 状态不能被非法覆盖。
- 同一业务幂等键不能产生多个业务结果。

常用手段：

- 数据库事务。
- 唯一约束。
- 条件更新。
- 乐观锁。
- 行级锁。

#### 5.5.2 哪些操作可以最终一致？

允许短暂延迟，但最终能够追上的操作，可以采用最终一致。

例如：

- Run Event 写入后，通过 SSE 推送给前端。
- Outbox 事件异步投递。
- 搜索索引异步更新。
- 统计数据异步汇总。

这些场景通常依靠持久化、重试、补偿和对账保证最终收敛。

#### 5.5.3 如何选择？

不要为了追求所有环节实时一致而引入不必要的分布式事务。

判断标准：

- 是否涉及资金、权限、审批等关键业务事实？
- 是否允许短时间内出现数据延迟？
- 是否有可靠的重试和恢复机制？
- 是否能够检测并修复不一致？

**核心结论：关键业务状态强一致，非关键异步传播可以最终一致。**

### 5.6 外部支付工具的可靠性设计

#### 5.6.1 为什么 HTTP 超时不能直接重试？

支付接口超时，不代表支付失败。

可能出现：

1. 请求已经到达支付服务。
2. 支付服务已经完成扣款。
3. 响应返回过程中网络断开。
4. 本地认为请求超时。

如果直接创建新的支付请求，可能重复扣款。

这属于典型的结果不确定问题。

#### 5.6.2 正确设计

需要组合使用以下机制：

**1. 业务幂等键**

同一笔业务支付使用稳定的幂等键，重复请求不能产生重复支付。

**2. 支付状态机**

明确维护状态，例如：

```text
PENDING
  |
  +--> SUCCEEDED
  |
  +--> FAILED
  |
  +--> UNKNOWN
```

UNKNOWN 表示结果暂时无法确认，不能直接当成失败。

**3. 外部状态查询**

超时后查询支付服务，确认交易是否已经成功。

**4. 对账机制**

定期核对本地支付记录与支付服务记录，发现并修复状态不一致。

**5. 审计与事件记录**

记录请求、响应、状态变化和关键业务操作，保证事后可追踪。

#### 5.6.3 为什么不能让 LLM 判断支付结果？

LLM 可以决定是否发起工具调用，但不能凭语言模型推断资金交易是否成功。

最终支付结果必须来自可信的支付服务响应、状态查询或对账结果。

**核心结论：外部副作用必须依靠业务幂等、状态机和对账机制保障，不能依赖模型推理。**

### 5.7 本节总结：企业级 Agent 的可靠性设计原则

| 机制 | 解决的问题 |
|---|---|
| Lease | 执行权有效期 |
| Fencing Token | 防止旧执行者迟到写入 |
| seq / Last-Event-ID | 事件顺序与断线恢复 |
| Checkpoint | 工作流中断恢复 |
| 业务幂等 | 防止重复业务副作用 |
| Outbox | 业务事务与消息投递的一致性 |
| 消费者幂等 | 防止重复消费 |
| 强一致约束 | 保证关键业务状态正确 |
| 最终一致 | 保证异步数据最终收敛 |
| 状态查询与对账 | 处理外部系统结果不确定 |

真正的企业级 Agent，不是简单地把 LLM、工具和工作流连接起来。

而是必须回答：

1. 执行者失效后怎么办？
2. 网络断开后如何恢复？
3. 工作流中断后如何继续？
4. 消息重复投递怎么办？
5. 外部副作用结果不确定怎么办？
6. 多个操作发生竞争时如何保证业务正确？

**企业级 Agent 的核心能力，不只是执行任务，而是在失败、重试、并发和恢复过程中，仍然保证业务结果正确。**