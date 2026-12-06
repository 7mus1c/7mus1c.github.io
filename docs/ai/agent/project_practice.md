# 企业级售后工单 Agent 项目实战

## 1. 项目需求分析与整体架构设计

### 1.1 项目目标

开发一个企业级售后工单 Agent 系统，包含三个核心部分：

1. 售后业务系统：管理客户、订单、工单和审批。
2. AI Agent 系统：理解客户需求，检索知识库，调用业务工具，执行售后流程。
3. 执行轨迹控制台：查看 Agent 执行过程、工具调用、审批记录和运行结果。

项目目标不是单纯开发一个聊天机器人，而是构建一个能够参与真实业务流程、具备权限控制、人工审批、状态持久化和执行追踪能力的企业级 Agent 应用。

### 1.2 核心业务场景

主要支持：

1. 售后政策咨询。
2. 订单查询。
3. 物流查询。
4. 退款申请。
5. 换货申请。
6. 投诉升级。
7. 人工审批。
8. Agent 执行过程追踪。

典型退款流程：

1. 客户提出退款请求。
2. Agent 识别退款意图。
3. 查询订单信息。
4. 检索退款政策。
5. 判断退款资格。
6. 提交人工审批。
7. 审批通过后恢复 Agent 执行。
8. 调用退款业务接口。
9. 保存退款结果和执行轨迹。
10. 通知客户。

退款等敏感操作必须由后端进行权限和业务规则校验，不能仅依赖模型判断。

### 1.3 用户角色

| 角色       | 职责                                    |
| ---------- | --------------------------------------- |
| Customer   | 创建工单、咨询问题、查看自己的工单      |
| Agent      | 查看工单、使用 Agent 辅助处理、提交审批 |
| Supervisor | 审批退款、换货、投诉升级                |
| Admin      | 管理用户、租户、权限、知识库和系统配置  |

### 1.4 核心业务模块

#### 1.4.1 用户与权限管理

- 用户注册和登录。
- JWT 身份认证。
- RBAC 角色权限。
- 多租户隔离。
- 用户与租户成员关系。

#### 1.4.2 售后工单管理

- 创建工单。
- 查询工单。
- 修改工单。
- 工单状态流转。
- 工单处理记录。
- 客户和订单关联。

#### 1.4.3 Agent 智能处理

- 理解用户意图。
- 规划处理步骤。
- 检索售后知识。
- 查询订单和物流。
- 调用业务工具。
- 请求人工审批。
- 恢复中断任务。
- 返回最终处理结果。

#### 1.4.4 RAG 知识库

存放：

- 退款政策。
- 换货政策。
- 商品售后规则。
- 物流处理规范。
- 投诉处理规范。
- 企业内部客服手册。

#### 1.4.5 人工审批

重点审批操作：

- 退款。
- 换货。
- 高价值订单处理。
- 投诉升级。
- 特殊售后处理。

#### 1.4.6 执行轨迹与评估

记录和分析：

- Agent 执行步骤。
- LLM 调用。
- Tool 调用。
- RAG 检索。
- 审批过程。
- 执行结果。
- 错误与耗时。

### 1.5 项目整体架构

系统分为五层。

**前端层**

- React。
- TypeScript。
- Vite。
- Ant Design。
- Zustand。
- TanStack Query。
- React Router。
- React REST 客户端，后续使用自定义 SSE Hook 订阅 Run 事件。

主要负责：

- 工单管理。
- Agent 对话。
- 执行轨迹。
- 人工审批。
- 评估看板。

**API 层**

- FastAPI。
- Pydantic。
- JWT。
- RBAC。
- REST API。
- FastAPI SSE 与项目自定义 Run 事件协议。

**Agent 层**

- LangChain。
- LangGraph。
- Deep Agents。
- Workflow。
- Subagents。
- RAG。
- Tools。
- Memory。
- HITL。

**业务与数据层**

- PostgreSQL。
- SQLAlchemy。
- Alembic。
- Redis。
- PostgresSaver。
- pgvector。

**观测与评估层**

- LangSmith。
- OpenTelemetry。
- Python Logging。

### 1.6 Agent 前端流式方案

首版使用 React 调用现有 FastAPI REST API，完成登录、工单页面和 Agent 对话。后台 Run 与事件接口就绪后，用自定义 SSE Hook 实现 Bearer 鉴权、重连与事件去重。

`@langchain/react` 作为选修。`useStream` 可以管理消息、工具调用和中断状态。需要这些能力时，可以验证与兼容 Agent Server 的接入，或通过 `AgentServerAdapter` 对接 FastAPI 的自定义命令与事件。

### 1.7 LangSmith 的职责

LangSmith 主要负责 Agent 运行追踪和质量评估。

核心功能：

1. Tracing：追踪 Agent 执行过程。
2. LLM 调用分析：查看模型输入、输出、耗时和 Token。
3. Tool 调用追踪：分析工具调用过程。
4. Prompt 调试：比较不同 Prompt 的效果。
5. Dataset：建立售后业务测试数据集。
6. Evaluation：评估 Agent 的回答和执行质量。
7. Regression Testing：比较不同版本的 Agent。
8. Online Evaluation：监控生产环境中的 Agent 质量。

LangSmith 和 OpenTelemetry 的区别：

| 技术          | 职责                                 |
| ------------- | ------------------------------------ |
| LangSmith     | Agent 调试、追踪、Prompt 和评估      |
| OpenTelemetry | 整个系统的日志、指标和分布式链路追踪 |

两者配合使用，不互相替代。

### 1.8 核心数据对象

| 数据对象          | 作用                |
| ----------------- | ------------------- |
| Tenant            | 企业租户            |
| User              | 用户                |
| Role / Permission | 角色与权限          |
| Customer          | 客户                |
| Order             | 订单                |
| Ticket            | 售后工单            |
| AgentRun          | 一次 Agent 执行任务 |
| RunEvent          | Agent 执行事件      |
| Approval          | 人工审批记录        |
| KnowledgeDocument | 知识库文档          |

需要区分：

- Ticket：一张售后工单。
- AgentRun：Agent 对某项任务的一次执行。
- RunEvent：执行过程中的一条事件。
- Approval：人工审批记录。

一张工单可以对应多次 Agent 执行，一次 Agent 执行也可以产生多条事件。

### 1.9 项目核心架构原则

1. Agent 不拥有最终业务权限，敏感操作必须由后端授权。
2. 业务数据与 Agent Checkpoint 分离。
3. Agent 执行支持中断和恢复。
4. 多租户数据必须隔离。
5. HTTP 请求生命周期与 Agent Run 生命周期分离。
6. 前端不承担最终安全判断。
7. LangSmith 评估贯穿开发和上线过程。
8. 所有重要业务操作必须可审计。

### 1.10 项目最终实施模块

1. 项目需求分析与整体架构设计。
2. 全栈工程初始化。
3. 基础设施搭建与应用日志，包括结构化日志、`request_id` 和敏感信息脱敏。
4. 用户、认证与权限系统。
5. 售后工单业务系统，包括工单状态流转、评论与操作记录。
6. Agent 核心系统。
7. LangSmith 集成。
8. 前端基础页面与 REST API 联调。
9. Agent Run 生命周期与后台执行。
10. Run Event、SSE 与首版执行时间线，支持断线后补齐事件。
11. 业务 Tools 与售后工作流。
12. RAG 知识库系统，包含检索权限过滤与政策来源引用。
13. Checkpoint 与状态恢复。
14. HITL、人工审批与前端审批页面。审批结果驱动后续执行。
15. 前后端协议与联调，按需验证 `@langchain/react`。
16. Agent 执行轨迹控制台，支持查看工具与审批详情、回放历史轨迹。
17. Deep Agents 复杂投诉研判与 MCP 扩展。
18. 安全测试与业务审计，覆盖租户隔离、工具权限、审批授权和关键操作记录。
19. LangSmith Dataset、Experiment 与 Agent 回归评估。
20. 前后端 CI/CD、测试环境发布与回退。使用 OpenTelemetry、Grafana 和 Loki 查询链路、指标与集中日志。

先用现有 Agent 验证 LangSmith 追踪，再通过 REST API 跑通登录、工单和对话流程。后台 Run 与事件流就绪后，执行轨迹控制台可以实时展示任务进度。

### 1.11 项目验收标准

最终项目必须具备：

- 可运行的 FastAPI 后端。
- 可运行的 React 前端。
- 可以完成真实业务流程的 Agent。
- 可检索的企业售后知识库。
- 可调用的订单、物流和退款工具。
- 可中断、可审批、可恢复的 Agent 工作流。
- 可查看的 Agent 执行轨迹。
- 可使用的 LangSmith Tracing 和 Evaluation。
- 完整的身份认证、权限和多租户隔离。
- 自动化测试和部署能力。

完成的是需求和架构设计，尚未完成代码实践。



## 2. 全栈工程初始化

### 2.1 目标

建立一个前后端分离的全栈项目。

项目采用：

| 技术              | 用途                  |
| ----------------- | --------------------- |
| Python            | 后端开发语言          |
| uv                | Python 项目与依赖管理 |
| FastAPI           | 后端 API 框架         |
| Uvicorn           | ASGI 服务运行器       |
| Pydantic Settings | 环境配置管理          |
| React             | 前端 UI 框架          |
| TypeScript        | 前端类型系统          |
| Vite              | 前端工程构建          |
| npm               | 前端依赖管理          |
| Git               | 版本管理              |

只搭建最小可运行工程，不连接 PostgreSQL、Redis，也不接入 LangGraph 和 LangSmith。

### 2.2 项目整体目录

项目名称：

```
after_sales_agent
```

采用以下目录结构：

```text
after_sales_agent/
│
├── backend/
│   ├── app/
│   │   ├── __init__.py
│   │   └── main.py
│   │
│   ├── .venv/
│   ├── .python-version
│   ├── pyproject.toml
│   ├── uv.lock
│   ├── .env.example
│   └── README.md
│
├── frontend/
│   ├── public/
│   ├── src/
│   ├── package.json
│   ├── package-lock.json
│   └── ...
│
├── docker/
├── docs/
├── scripts/
├── .gitignore
└── README.md
```

目录职责：

| 目录     | 职责                               |
| -------- | ---------------------------------- |
| backend  | Python 后端、API、Agent、业务服务  |
| frontend | React 页面、Agent 交互、管理控制台 |
| docker   | Docker 和基础设施配置              |
| docs     | 项目架构、技术文档                 |
| scripts  | 数据初始化和辅助脚本               |

前后端是两个独立工程，分别管理依赖，但统一使用根目录的 Git 仓库。

### 2.3 Python 项目初始化

进入项目根目录：

```bash
mkdir after_sales_agent
cd after_sales_agent

mkdir backend
cd backend
```

初始化：

```bash
uv init
```

安装依赖：

```bash
uv add fastapi "uvicorn[standard]" pydantic-settings
```

依赖职责：

- fastapi：提供 HTTP API 框架。
- uvicorn：启动 FastAPI 应用。
- pydantic-settings：读取和管理环境配置。

### 2.4 Python 项目采用 Flat Layout

本项目后端采用 Flat Layout，不使用 `src` 目录。

实际结构：

```text
backend/
├── app/
│   ├── __init__.py
│   └── main.py
├── pyproject.toml
└── uv.lock
```

Flat Layout 的特点：

Python 源代码包直接放在项目根目录下。

与之对应的另一种方式是 Src Layout：

```text
backend/
├── src/
│   └── app/
│       ├── __init__.py
│       └── main.py
└── pyproject.toml
```

两种布局都可以使用，本项目统一采用 Flat Layout。

### 2.5 pyproject.toml 配置

本项目使用 uv 默认的 `uv_build` 构建后端。

核心配置：

```toml
[project]
name = "backend"
version = "0.1.0"
description = "Add your description here"
readme = "README.md"
authors = [
    { name = "7mus1c", email = "7mus1c@163.com" }
]
requires-python = ">=3.14"
dependencies = [
    "fastapi>=0.165.0",
    "pydantic-settings>=2.16.3",
    "uvicorn[standard]>=0.54.0",
]

[build-system]
requires = ["uv_build>=0.12.19,<0.13.0"]
build-backend = "uv_build"

[tool.uv.build-backend]
module-name = "app"
module-root = ""
```

重点理解：

```toml
[tool.uv.build-backend]
module-name = "app"
module-root = ""
```

- module-name：指定 Python 模块名称为 app。
- module-root：指定模块根目录。

`module-root = ""` 表示模块直接放在项目根目录，不需要从 `src` 目录寻找。

因此，uv 会寻找：

```text
backend/app/
```

而不是：

```text
backend/src/backend/
```

之前遇到的错误：

```text
Expected a Python module at:
src/backend/__init__.py
```

原因是打包配置与实际目录结构不一致。

修改为当前 Flat Layout 配置后，问题解决。

### 2.6 创建 FastAPI 应用

创建目录：

```bash
mkdir app
touch app/__init__.py
touch app/main.py
```

文件：`backend/app/main.py`

```python
from fastapi import FastAPI

app = FastAPI(
    title="After Sales Agent API",
    description="Enterprise After Sales Agent System",
    version="0.1.0",
)


@app.get("/health")
async def health_check():
    return {
        "status": "ok",
        "service": "after-sales-agent",
    }
```

核心知识：

- FastAPI()：创建 FastAPI 应用实例。
- app：FastAPI 应用对象。
- @app.get()：注册 GET 接口。
- /health：健康检查路径。
- health_check()：处理请求的异步函数。

### 2.7 启动 FastAPI

在 backend 目录下执行：

```bash
uv run uvicorn app.main:app --reload
```

命令拆解：

| 参数         | 含义                           |
| ------------ | ------------------------------ |
| uv run       | 使用当前 uv 项目环境执行命令   |
| uvicorn      | ASGI 服务运行器                |
| app.main:app | 从 app/main.py 中加载 app 对象 |
| --reload     | 开发期间检测代码变化并重新加载 |

`app.main:app` 的含义：

```text
app.main:app
  │   │   │
  │   │   └── FastAPI 应用对象
  │   └────── main.py 模块
  └────────── app Python 包
```

成功启动后会看到：

```text
Uvicorn running on http://127.0.0.1:8000

Application startup complete.
```

### 2.8 FastAPI 接口验证

健康检查：

```text
http://127.0.0.1:8000/health
```

预期返回：

```json
{
  "status": "ok",
  "service": "after-sales-agent"
}
```

Swagger 文档：

```text
http://127.0.0.1:8000/docs
```

可以查看和测试已经注册的 API。

Swagger 是 FastAPI 根据接口信息自动生成的交互式 API 文档。

### 2.9 React 前端初始化

回到项目根目录：

```bash
cd ..
```

创建 React + TypeScript 工程：

```bash
npm create vite@latest frontend -- --template react-ts
```

进入前端：

```bash
cd frontend
```

安装依赖：

```bash
npm install
```

启动：

```bash
npm run dev
```

访问 Vite 输出的本地地址。

通常为：

```text
http://localhost:5173/
```

### 2.10 React 项目目录

Vite 创建的目录：

```text
frontend/
├── public/
├── src/
│   ├── assets/
│   ├── App.tsx
│   ├── App.css
│   ├── index.css
│   └── main.tsx
├── index.html
├── package.json
├── package-lock.json
├── tsconfig.json
└── vite.config.ts
```

核心文件：

| 文件           | 职责            |
| -------------- | --------------- |
| main.tsx       | React 应用入口  |
| App.tsx        | React 根组件    |
| App.css        | 根组件样式      |
| index.css      | 全局样式        |
| index.html     | HTML 页面入口   |
| package.json   | 前端依赖和脚本  |
| vite.config.ts | Vite 构建配置   |
| tsconfig.json  | TypeScript 配置 |

React 启动关系：

```text
index.html
    ↓
main.tsx
    ↓
App.tsx
    ↓
页面组件
```

注意：

后端采用 Flat Layout，不代表前端也要删除 `src`。

两个工程的目录结构是独立的。

### 2.11 前端技术栈后续规划

后续逐步添加：

| 技术             | 用途                     |
| ---------------- | ------------------------ |
| Ant Design       | 企业后台 UI 组件         |
| React Router     | 页面路由                 |
| Zustand          | 前端 UI 状态管理         |
| TanStack Query   | 服务端数据请求与缓存     |
| `@langchain/react` | 选修，见 1.6 节 |
| ECharts          | 数据统计与评估看板       |

不提前安装这些依赖，避免工程初始化阶段引入不必要的复杂度。

### 2.12 环境变量配置

创建：`backend/.env.example`

```env
APP_NAME=After Sales Agent API
APP_ENV=development
DEBUG=true
API_PREFIX=/api/v1

# 后续添加
# DATABASE_URL=
# REDIS_URL=
# LANGSMITH_API_KEY=
```

`.env.example` 是环境变量模板，可以提交 Git。

真实 `.env` 存放本地配置，不应提交 Git。

### 2.13 Git 版本管理

整个项目采用统一的 Git 根仓库：

```text
after_sales_agent/
├── .git/
├── backend/
├── frontend/
├── docker/
├── docs/
└── scripts/
```

初始化：

```bash
git init
git add .
git commit -m "chore: initialize full-stack project"
```

如果 backend 目录中存在独立的 `.git`，可能会导致根目录执行 `git add .` 失败。

例如：

```text
error: 'backend/' does not have a commit checked out
```

这通常意味着 backend 是一个独立 Git 仓库或 Git 子模块。

如果确认不需要保留 backend 的独立仓库历史，可以删除：

```bash
rm -rf backend/.git
```

然后重新执行：

```bash
git add .
git commit -m "chore: initialize full-stack project"
```

注意：只在确认不需要独立仓库历史时删除内部 `.git`。

### 2.14 .gitignore 配置

根目录 `.gitignore`：

```gitignore
# Python
__pycache__/
*.py[cod]
.venv/
.pytest_cache/
.mypy_cache/
.ruff_cache/

# Environment
.env
.env.*
!.env.example

# Node
node_modules/
dist/
coverage/

# IDE
.idea/
.vscode/

# OS
.DS_Store
Thumbs.db

# Logs
*.log
```

需要提交：

- Python 源代码。
- pyproject.toml。
- uv.lock。
- React 源代码。
- package.json。
- package-lock.json。
- 项目文档。

不应该提交：

- .env。
- .venv。
- node_modules。
- 构建产物。

### 2.15 README 配置

根目录 README.md：

```markdown
# After Sales Agent

企业级售后工单 Agent 系统。

## Project Structure

- backend: Python + FastAPI
- frontend: React + TypeScript
- docker: Infrastructure
- docs: Documentation
- scripts: Scripts

## Backend

cd backend

uv sync
uv run uvicorn app.main:app --reload

## Frontend

cd frontend

npm install
npm run dev
```

### 2.16 最终验收标准

| 验收项目        | 完成标准                         |
| --------------- | -------------------------------- |
| Python 项目     | 使用 uv 初始化                   |
| Python 目录     | Flat Layout                      |
| Python 打包配置 | module-name = app                |
| FastAPI         | 成功启动                         |
| 健康检查        | /health 正常返回                 |
| Swagger         | /docs 正常打开                   |
| React           | Vite + TypeScript 正常运行       |
| 项目配置        | .gitignore、README、环境变量模板 |
| Git             | 根目录统一版本管理               |

### 2.17 实践完成情况

已实际完成：

1. Python 后端初始化。
2. Flat Layout 目录结构调整。
3. uv 打包配置调整。
4. FastAPI 启动。
5. /health 验证。
6. /docs 验证。
7. React + TypeScript 初始化。
8. 前端启动验证。

Git 根仓库已初始化；首次提交以本地实际提交结果为准。

## 3. 基础设施搭建：PostgreSQL、Redis 与 Docker Compose

### 3.1 本节目标

在正式开发售后工单 Agent 之前，需要先准备好项目依赖的基础设施。

本节搭建 3 个核心组件：

| 组件       | 作用                           |
| ---------- | ------------------------------ |
| Docker     | 运行和管理基础设施容器         |
| PostgreSQL | 保存业务数据、Agent 执行记录等 |
| Redis      | 缓存、短期状态存储、分布式协调 |

本节完成后，项目将具备以下基础环境：

- Docker Desktop 正常运行。
- PostgreSQL 容器正常运行。
- pgvector 扩展安装成功。
- Redis 容器正常运行。
- PostgreSQL 和 Redis 可以通过 DataGrip 管理。
- Docker Volume 可以保存数据。
- 容器重启后数据仍然存在。

### 3.2 Docker 基础认知

#### 3.2.1 什么是 Docker？

Docker 是一个容器化工具。

简单理解：

我们开发项目时，需要 PostgreSQL、Redis 等软件。

如果直接在电脑上安装这些软件：

- 需要自己安装和配置。
- 不同项目可能需要不同版本。
- 卸载和升级比较麻烦。
- 团队成员的环境可能不一致。

Docker 可以把这些软件运行在独立容器中。

例如：

```text
after_sales_agent
│
├── PostgreSQL 容器
│   └── 保存业务数据
│
└── Redis 容器
    └── 缓存和协调
```

每个容器拥有相对独立的运行环境。

#### 3.2.2 Docker 的几个核心概念

| 概念           | 含义                         |
| -------------- | ---------------------------- |
| Image          | 镜像，可以理解为软件运行模板 |
| Container      | 容器，镜像运行后的实例       |
| Volume         | 数据卷，用于持久化数据       |
| Port           | 端口映射，让宿主机访问容器   |
| Network        | 容器之间的网络               |
| Dockerfile     | 描述如何构建镜像             |
| Docker Compose | 使用配置文件管理多个容器     |

需要特别理解：

**镜像和容器不是一回事。**

例如：

```text
PostgreSQL Image
       |
       | docker run
       ↓
PostgreSQL Container
```

镜像是模板，容器是运行中的实例。

#### 3.2.3 什么是 Docker Compose？

Docker Compose 用来管理多个容器。

如果没有 Compose，我们可能需要分别启动：

```bash
docker run ...
docker run ...
```

使用 Compose，可以把 PostgreSQL 和 Redis 放在同一个 YAML 文件中统一管理。

例如：

```bash
docker compose up -d
```

就可以同时启动多个服务。

对于我们的项目，Docker Compose 负责管理：

- PostgreSQL
- Redis
- 后续可能增加的其他基础设施

### 3.3 Docker Desktop 环境准备

#### 3.3.1 安装与启动

macOS 使用 Docker Desktop。

启动：

```bash
open -a Docker
```

查看 Docker 版本：

```bash
docker --version
```

查看 Compose 版本：

```bash
docker compose version
```

检查 Docker 服务：

```bash
docker info
```

查看当前运行的容器：

```bash
docker ps
```

注意：

如果 Docker Desktop 没有启动，执行 `docker info` 可能会出现连接 Docker Engine 失败的错误。

#### 3.3.2 当前环境验证

本项目已经验证：

```text
Docker CLI: 29.6.1
Docker Compose: v5.2.0
Docker Engine: 29.6.1
Architecture: aarch64
```

Docker Desktop 正常运行。

### 3.4 项目 Docker 目录结构

项目采用以下结构：

```text
after_sales_agent/
│
├── backend/
│   └── app/
│
├── frontend/
│
├── docker/
│   └── docker-compose.yml
│
├── .env
│
├── .gitignore
│
└── README.md
```

其中：

- `docker/`：存放 Docker 相关配置。
- `docker-compose.yml`：定义需要运行的容器。
- `.env`：存放环境变量和本地开发配置。

注意：

`.env` 中可能包含数据库密码，不能提交到 Git。

建议在 `.gitignore` 中添加：

```gitignore
.env
.env.*
!.env.example
```

如果需要团队共享配置，可以提供 `.env.example`，但里面不能放真实密码。

### 3.5 环境变量配置

在项目根目录创建 `.env`：

```env
POSTGRES_DB=after_sales_agent
POSTGRES_USER=agent_admin
POSTGRES_PASSWORD=dev_password_change_me
POSTGRES_PORT=5432
```

这些配置分别代表：

| 环境变量          | 含义           |
| ----------------- | -------------- |
| POSTGRES_DB       | 数据库名称     |
| POSTGRES_USER     | 数据库用户名   |
| POSTGRES_PASSWORD | 数据库密码     |
| POSTGRES_PORT     | 宿主机映射端口 |

为什么要使用环境变量？

因为数据库密码不应该直接写死在 Docker Compose 配置文件中。

后续部署到不同环境时，可以使用不同的配置。

### 3.6 PostgreSQL 容器搭建

#### 3.6.1 为什么选择 PostgreSQL？

PostgreSQL 是项目的主要关系型数据库。

我们需要它保存：

- 用户信息
- 租户信息
- 角色和权限
- 售后工单
- 订单信息
- Agent 执行记录
- 执行事件
- 人工审批记录
- RAG 知识库数据

后续还会使用 PostgreSQL 的 pgvector 扩展实现向量检索。

#### 3.6.2 为什么使用 pgvector 镜像？

普通 PostgreSQL 镜像不一定预装 pgvector。

我们的项目需要向量检索，因此直接使用：

```yaml
image: pgvector/pgvector:pg17
```

这个镜像基于 PostgreSQL 17，并包含 pgvector 扩展。

这样不需要另外安装向量数据库，也可以在 PostgreSQL 中存储和检索向量。

#### 3.6.3 PostgreSQL Compose 配置

在 `docker/docker-compose.yml` 中添加：

```yaml
services:
  postgres:
    image: pgvector/pgvector:pg17
    restart: unless-stopped

    environment:
      POSTGRES_DB: ${POSTGRES_DB}
      POSTGRES_USER: ${POSTGRES_USER}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}

    ports:
      - "127.0.0.1:${POSTGRES_PORT}:5432"

    volumes:
      - postgres_data:/var/lib/postgresql/data

    healthcheck:
      test:
        - CMD-SHELL
        - pg_isready -U ${POSTGRES_USER} -d ${POSTGRES_DB}
      interval: 5s
      timeout: 5s
      retries: 5

volumes:
  postgres_data:
```

#### 3.6.4 理解关键配置

**image**

```yaml
image: pgvector/pgvector:pg17
```

指定使用哪个镜像。

**environment**

```yaml
environment:
  POSTGRES_DB: ${POSTGRES_DB}
```

将 `.env` 中的环境变量传递给容器。

**ports**

```yaml
ports:
  - "127.0.0.1:5432:5432"
```

格式：

```text
宿主机 IP:宿主机端口:容器端口
```

这里代表：

```text
Mac localhost:5432
        |
        ↓
PostgreSQL 容器:5432
```

绑定 `127.0.0.1` 是为了限制本地开发环境只允许宿主机访问，不直接暴露给外部网络。

**volumes**

```yaml
volumes:
  - postgres_data:/var/lib/postgresql/data
```

作用是保存 PostgreSQL 数据。

容器删除或重新创建后，只要 Volume 没有被删除，数据库数据仍然存在。

**healthcheck**

```yaml
healthcheck:
  test:
    - CMD-SHELL
    - pg_isready -U ${POSTGRES_USER} -d ${POSTGRES_DB}
```

用于检查 PostgreSQL 是否真正可以接受连接。

容器启动不代表数据库已经准备好。

#### 3.6.5 启动 PostgreSQL

在项目根目录执行：

```bash
docker compose \
  --env-file .env \
  -f docker/docker-compose.yml \
  up -d postgres
```

查看容器：

```bash
docker ps
```

查看日志：

```bash
docker compose \
  --env-file .env \
  -f docker/docker-compose.yml \
  logs postgres
```

检查容器状态：

```bash
docker compose \
  --env-file .env \
  -f docker/docker-compose.yml \
  ps
```

确认 PostgreSQL 状态为 `healthy`。

### 3.7 pgvector 扩展安装与验证

#### 3.7.1 什么是 pgvector？

pgvector 是 PostgreSQL 的向量扩展。

普通数据库主要保存：

```text
工单编号
用户 ID
订单编号
工单内容
创建时间
```

而 RAG 还需要保存文本对应的向量。

例如：

```text
原始文本：
商品收到后无法开机。

Embedding：
[0.12, 0.35, 0.67, ...]
```

pgvector 允许 PostgreSQL 保存和检索这种向量数据。

后续可以使用它实现：

- 知识库向量存储
- 相似度检索
- RAG 召回
- 向量与业务数据联合查询

#### 3.7.2 创建扩展

进入 PostgreSQL：

```bash
docker compose \
  --env-file .env \
  -f docker/docker-compose.yml \
  exec postgres \
  psql -U agent_admin -d after_sales_agent
```

执行：

```sql
CREATE EXTENSION IF NOT EXISTS vector;
```

检查扩展：

```sql
SELECT extversion
FROM pg_extension
WHERE extname = 'vector';
```

如果看到版本号，说明扩展安装成功。

本项目实际验证结果：

```text
extversion
----------
0.8.7
```

#### 3.7.3 为什么要安装扩展？

因为后续 RAG 系统会使用 PostgreSQL 保存知识库向量。

如果没有启用 pgvector，数据库就无法直接使用它提供的向量类型和相关检索能力。

注意：

安装扩展和创建向量表是两件事。

本节只完成扩展安装，后续 RAG 实际开发时再创建对应的数据表和索引。

### 3.8 DataGrip 连接 PostgreSQL

#### 3.8.1 为什么使用 DataGrip？

DataGrip 是 JetBrains 提供的数据库管理工具。

我们可以通过图形界面：

- 查看数据库和表。
- 执行 SQL。
- 查看数据。
- 管理索引。
- 查看表结构。
- 调试数据库查询。

不需要每次都进入 Docker 容器执行命令。

#### 3.8.2 创建 PostgreSQL 数据源

在 DataGrip 中：

1. 点击左上角 `+`。
2. 选择 `Data Source`。
3. 选择 `PostgreSQL`。
4. 填写连接信息。

配置：

| 配置项   | 值                |
| -------- | ----------------- |
| Host     | localhost         |
| Port     | 5432              |
| Database | after_sales_agent |
| User     | agent_admin       |
| Password | 从 `.env` 中读取  |

点击 `Test Connection`。

如果提示下载驱动，点击下载。

连接成功后点击 `Apply` 和 `OK`。

#### 3.8.3 验证 PostgreSQL

打开 DataGrip 的 SQL Console。

执行：

```sql
SELECT version();
```

查看数据库版本。

再执行：

```sql
SELECT extversion
FROM pg_extension
WHERE extname = 'vector';
```

确认 pgvector 扩展存在。

本项目已经完成 PostgreSQL 的 DataGrip 连接和验证。

### 3.9 Redis 容器搭建

#### 3.9.1 为什么需要 Redis？

PostgreSQL 和 Redis 的职责不同。

PostgreSQL 主要负责长期业务数据。

Redis 主要负责快速访问的短期数据和协调信息。

在我们的 Agent 项目中，Redis 可以用于：

- 缓存常用数据。
- 缓存部分 RAG 查询结果。
- 保存短期状态。
- 限流计数。
- 分布式锁。
- 任务协调。

例如：

用户频繁查询某个订单时，可以根据业务设计缓存查询结果，减少数据库压力。

注意：

Redis 不是 PostgreSQL 的替代品。

重要业务数据仍然应该保存在 PostgreSQL 中。

#### 3.9.2 Redis Compose 配置

在 `docker/docker-compose.yml` 中增加：

```yaml
  redis:
    image: redis:8
    restart: unless-stopped

    ports:
      - "127.0.0.1:6379:6379"

    command: redis-server --appendonly yes

    volumes:
      - redis_data:/data

    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 5s
      timeout: 3s
      retries: 5
```

同时在文件底部的 volumes 中增加：

```yaml
volumes:
  postgres_data:
  redis_data:
```

#### 3.9.3 理解 Redis 配置

**image**

```yaml
image: redis:8
```

使用 Redis 8 镜像。

**ports**

```yaml
ports:
  - "127.0.0.1:6379:6379"
```

将宿主机 6379 端口映射到容器 6379 端口。

**command**

```yaml
command: redis-server --appendonly yes
```

开启 Redis AOF 持久化。

AOF 是 Redis 的一种持久化方式，会记录数据变更操作。

**volumes**

```yaml
volumes:
  - redis_data:/data
```

将 Redis 数据目录挂载到 Docker Volume。

这样容器重新创建后，数据仍然可以恢复。

#### 3.9.4 启动 Redis

```bash
docker compose \
  --env-file .env \
  -f docker/docker-compose.yml \
  up -d redis
```

查看运行状态：

```bash
docker ps
```

确认 Redis 状态为 `healthy`。

### 3.10 Redis CLI 基础操作

#### 3.10.1 进入 Redis CLI

执行：

```bash
docker compose \
  --env-file .env \
  -f docker/docker-compose.yml \
  exec redis redis-cli
```

进入 Redis 命令行。

#### 3.10.2 SET 和 GET

写入数据：

```redis
SET project after_sales_agent
```

读取数据：

```redis
GET project
```

结果：

```text
"after_sales_agent"
```

理解：

- SET：保存数据。
- GET：读取数据。

#### 3.10.3 设置过期时间

执行：

```redis
SET test_key hello EX 60
```

意思是：

保存一个 Key：

```text
test_key
```

Value：

```text
hello
```

60 秒后自动过期。

查看剩余时间：

```redis
TTL test_key
```

删除 Key：

```redis
DEL test_key
```

#### 3.10.4 本节需要理解的 Redis 命令

| 命令   | 作用                 |
| ------ | -------------------- |
| SET    | 设置 Key             |
| GET    | 获取 Value           |
| DEL    | 删除 Key             |
| EX     | 设置过期时间，单位秒 |
| TTL    | 查看剩余过期时间     |
| EXISTS | 检查 Key 是否存在    |
| PING   | 检查 Redis 是否正常  |

退出 Redis CLI：

```redis
exit
```

本项目已经完成 Redis CLI 的基础操作验证。

### 3.11 DataGrip 连接 Redis

#### 3.11.1 Redis 是否可以连接 DataGrip？

可以。

DataGrip 支持 Redis 数据源。

因此，我们不需要额外安装 Redis 图形化客户端。

可以统一使用 DataGrip 管理：

- PostgreSQL
- Redis

不过两者的管理方式不同：

| 数据库     | DataGrip 主要用途                        |
| ---------- | ---------------------------------------- |
| PostgreSQL | 查看表、管理结构、执行 SQL、查看业务数据 |
| Redis      | 浏览 Key、查看 Value、执行 Redis 命令    |

#### 3.11.2 创建 Redis 数据源

在 DataGrip 中：

1. 点击左上角 `+`。
2. 选择 `Data Source`。
3. 选择 `Redis`。

填写以下配置：

| 配置项             | 值         |
| ------------------ | ---------- |
| Connection type    | Standalone |
| Host               | localhost  |
| Port               | 6379       |
| Database           | 0          |
| Authentication     | No auth    |
| Password           | 留空       |
| Default key filter | `.*`       |

注意：

本地 Redis 当前没有配置密码，因此选择 `No auth`。

如果后续给 Redis 增加密码，需要同步调整 DataGrip 的认证配置。

#### 3.11.3 测试连接

点击：

```text
Test Connection
```

如果提示下载 Redis Driver，按照提示下载。

连接成功后：

```text
Apply
→ OK
```

#### 3.11.4 使用 DataGrip 查看 Redis

连接成功后，可以在 DataGrip 中查看 Redis 数据源。

例如之前通过 CLI 写入的：

```redis
SET project after_sales_agent
```

可以在 DataGrip 中找到对应的 Key：

```text
project
```

并查看对应 Value：

```text
after_sales_agent
```

也可以通过 Redis Console 执行：

```redis
GET project
```

查看数据。

执行：

```redis
TTL test_key
```

查看过期时间。

注意：

DataGrip 的 Redis 集成主要用于浏览数据和执行命令。部分数据编辑能力可能受当前 DataGrip 版本限制，修改数据时可以直接使用 Redis Console。

### 3.12 PostgreSQL 和 Redis 的访问地址

这里有一个非常重要的区别。

#### 3.12.1 从 Mac 本机访问容器

```text
PostgreSQL:
localhost:5432

Redis:
localhost:6379
```

例如：

- DataGrip 使用 `localhost:5432` 连接 PostgreSQL。
- DataGrip 使用 `localhost:6379` 连接 Redis。
- 本机运行的 Python 后端也可以使用这些地址。

#### 3.12.2 从 Docker 内部的其他容器访问

如果后续把 FastAPI 后端也放进 Docker Compose，那么应该使用服务名：

```text
PostgreSQL:
postgres:5432

Redis:
redis:6379
```

为什么？

因为 Compose 会为服务创建内部网络，容器可以通过服务名称互相访问。

例如：

```text
backend 容器
    |
    ├── postgres:5432
    |
    └── redis:6379
```

注意：

容器内部的 `localhost` 指向当前容器自己，而不是 PostgreSQL 或 Redis 容器。

这是 Docker 开发中非常容易出现的问题。

### 3.13 Docker Volume 数据持久化

#### 3.13.1 为什么需要 Volume？

容器是可以删除和重新创建的。

如果数据库数据只存在容器自身的可写层中，删除容器可能导致数据丢失。

所以我们需要 Volume。

例如：

```yaml
volumes:
  - postgres_data:/var/lib/postgresql/data
```

表示：

将 PostgreSQL 数据目录保存在独立的 Docker Volume 中。

Redis 同理：

```yaml
volumes:
  - redis_data:/data
```

#### 3.13.2 Volume 与 Container 的区别

```text
Docker Container
    |
    | 使用
    ↓
Docker Volume
    |
    ↓
保存实际数据
```

容器负责运行软件。

Volume 负责保存数据。

因此：

- 删除容器不一定删除 Volume。
- 重新创建容器可以继续使用原来的 Volume。
- 执行 `docker compose down -v` 会删除 Compose 管理的 Volume，可能导致数据库数据丢失。

特别注意：

不要随便执行：

```bash
docker compose down -v
```

除非你明确知道自己要删除数据库持久化数据。

### 3.14 数据持久化验证

仅仅配置 Volume 还不够，需要实际验证。

#### 3.14.1 验证 PostgreSQL

先确认 pgvector 已经安装：

```bash
docker compose \
  --env-file .env \
  -f docker/docker-compose.yml \
  exec postgres \
  psql -U agent_admin -d after_sales_agent \
  -c "SELECT extversion FROM pg_extension WHERE extname = 'vector';"
```

得到结果：

```text
extversion
----------
0.8.7
```

然后重启容器：

```bash
docker compose \
  --env-file .env \
  -f docker/docker-compose.yml \
  restart
```

重新执行上面的查询。

如果仍然能够查询到 pgvector 版本，说明 PostgreSQL 数据和扩展信息在容器重启后仍然存在。

#### 3.14.2 验证 Redis

先写入数据：

```redis
SET project after_sales_agent
```

重启容器：

```bash
docker compose \
  --env-file .env \
  -f docker/docker-compose.yml \
  restart
```

重新查询：

```bash
docker compose \
  --env-file .env \
  -f docker/docker-compose.yml \
  exec redis redis-cli GET project
```

如果得到：

```text
"after_sales_agent"
```

说明 Redis 数据在本次容器重启后成功恢复。

注意：

这次验证证明了重启后的数据可恢复，不等于已经完成生产环境的备份、灾难恢复和数据恢复演练。

### 3.15 常用 Docker Compose 命令

本项目所有 Compose 命令都需要指定环境变量文件和 Compose 文件路径：

```bash
docker compose \
  --env-file .env \
  -f docker/docker-compose.yml
```

#### 3.15.1 启动所有服务

```bash
docker compose \
  --env-file .env \
  -f docker/docker-compose.yml \
  up -d
```

#### 3.15.2 停止服务

```bash
docker compose \
  --env-file .env \
  -f docker/docker-compose.yml \
  stop
```

#### 3.15.3 重启服务

```bash
docker compose \
  --env-file .env \
  -f docker/docker-compose.yml \
  restart
```

#### 3.15.4 查看容器状态

```bash
docker compose \
  --env-file .env \
  -f docker/docker-compose.yml \
  ps
```

#### 3.15.5 查看日志

```bash
docker compose \
  --env-file .env \
  -f docker/docker-compose.yml \
  logs -f
```

#### 3.15.6 查看指定服务日志

```bash
docker compose \
  --env-file .env \
  -f docker/docker-compose.yml \
  logs -f postgres
```

#### 3.15.7 停止并删除容器和网络

```bash
docker compose \
  --env-file .env \
  -f docker/docker-compose.yml \
  down
```

注意：普通 `down` 不会删除命名 Volume。

#### 3.15.8 停止并删除容器、网络和 Volume

```bash
docker compose \
  --env-file .env \
  -f docker/docker-compose.yml \
  down -v
```

注意：这个命令可能导致数据库数据丢失，不要随意执行。

### 3.16 本节最终基础设施架构

完成本节后，基础设施关系如下：

```text
Mac 开发环境
│
├── DataGrip
│   ├── PostgreSQL localhost:5432
│   └── Redis localhost:6379
│
└── Docker Desktop
    │
    └── Docker Compose
        │
        ├── PostgreSQL Container
        │   ├── PostgreSQL 17
        │   ├── pgvector 0.8.7
        │   └── postgres_data
        │
        └── Redis Container
            ├── Redis 8
            ├── AOF
            └── redis_data
```

后续 FastAPI 后端会连接 PostgreSQL 和 Redis。

最终的项目运行关系：

```text
React Frontend
      |
      ↓
FastAPI Backend
      |
      ├── PostgreSQL
      │   ├── 用户
      │   ├── 工单
      │   ├── Agent 执行记录
      │   └── RAG 知识库
      │
      └── Redis
          ├── 缓存
          ├── 限流
          └── 分布式协调
```

## 4. 用户、认证与权限系统

### 4.1 本节概述与系统设计

#### 4.1.1 为什么企业级 Agent 需要用户认证与权限系统？

普通的聊天机器人通常只需要接收用户输入，然后调用大模型生成回答。

但企业级 Agent 不一样。

例如，一个售后工单 Agent 可能需要执行以下操作：

- 查询客户订单。
- 查看物流信息。
- 创建售后工单。
- 发起退款申请。
- 审批退款。
- 查看客户信息。
- 修改工单状态。
- 升级投诉。

这些操作涉及真实的企业数据和业务权限。

如果没有身份认证和权限控制，就可能出现：

1. 客户 A 查询到客户 B 的订单。
2. 普通客服执行只有主管才能执行的退款审批。
3. 一个租户访问另一个租户的工单。
4. 已离职的员工继续使用旧 Token 访问系统。
5. 已经停用的企业租户仍然可以使用 Agent。

因此，企业级 Agent 不仅要判断用户提出了什么要求，还必须判断：

- 当前用户是谁？
- 当前用户属于哪个企业？
- 当前用户具有什么角色？
- 当前用户拥有哪些权限？
- 当前用户是否有权访问目标数据？
- 当前用户和所属租户是否仍然有效？

这就是本节要建立的基础。

#### 4.1.2 系统整体结构

本项目采用多租户 + RBAC 的认证授权架构。

核心关系：

```text
Tenant
  |
  | 一个租户拥有多个用户
  |
  +------ User
             |
             | 多对多
             |
          UserRole
             |
             | 多对一
             |
            Role
             |
             | 多对多
             |
       RolePermission
             |
             |
         Permission
```

其中：

- Tenant：企业租户。
- User：租户中的用户。
- Role：用户角色。
- Permission：具体操作权限。
- UserRole：用户与角色之间的关联。
- RolePermission：角色与权限之间的关联。

整体认证请求链路：

```text
客户端
  |
  | 1. 提交登录信息
  v
FastAPI Login API
  |
  v
用户认证 Service
  |
  | 2. 查询用户和租户
  | 3. 验证密码
  v
PostgreSQL
  |
  | 4. 登录成功
  v
JWT 签发
  |
  | 5. 返回 Access Token
  v
客户端保存 Token
  |
  | 6. 后续请求携带 Bearer Token
  v
FastAPI
  |
  v
get_current_user
  |
  | 7. 验证 JWT
  | 8. 查询数据库用户
  | 9. 检查租户状态
  v
当前用户身份
  |
  v
require_permission
  |
  | 10. 查询用户权限
  | 11. 判断是否具有操作权限
  v
业务 API
  |
  v
执行业务操作
```

这里需要明确区分两个过程：

- Authentication：身份认证，解决用户是谁的问题。
- Authorization：权限授权，解决用户能做什么的问题。

身份认证成功，不代表权限授权一定成功。

#### 4.1.3 本节技术栈

| 技术            | 用途                       |
| --------------- | -------------------------- |
| PostgreSQL      | 存储用户、租户、角色和权限 |
| SQLAlchemy 2.x  | ORM 和异步数据库访问       |
| Alembic         | 数据库结构迁移             |
| FastAPI         | API 和依赖注入             |
| Pydantic        | 请求和响应数据校验         |
| pwdlib + Argon2 | 密码哈希                   |
| PyJWT           | JWT 签发和验证             |
| pytest          | 自动化测试                 |
| pytest-asyncio  | 异步测试                   |
| HTTPX           | API 测试客户端             |

### 4.2 PostgreSQL 多租户数据建模

#### 4.2.1 什么是多租户？

多租户（Multi-Tenancy）是一种让多个企业或组织共同使用同一套软件系统，同时保持各自数据隔离的架构设计。

例如，我们的售后工单 Agent 可能同时服务：

- A 公司。
- B 公司。
- C 公司。

三个企业使用相同的应用程序，但每个企业只能访问自己的业务数据。

一种常见实现方式是共享数据库、共享 Schema、通过 tenant_id 区分数据。

```text
PostgreSQL
    |
    +-- tenants
    |
    +-- users
    |     |
    |     +-- tenant_id = A
    |     +-- tenant_id = B
    |     +-- tenant_id = C
    |
    +-- tickets
          |
          +-- tenant_id = A
          +-- tenant_id = B
          +-- tenant_id = C
```

这种方式的优点：

1. 多个企业共用数据库基础设施。
2. 数据库维护成本相对较低。
3. 不需要为每个企业单独部署一套系统。
4. 方便统一升级和维护。

缺点是应用程序必须严格执行租户隔离，否则容易发生跨租户数据泄露。

#### 4.2.2 为什么需要 tenant_id？

假设 users 表中存在以下数据：

| id   | tenant_id | username |
| ---- | --------- | -------- |
| U001 | T001      | admin    |
| U002 | T002      | admin    |
| U003 | T001      | customer |

如果只设置 username 全局唯一，那么不同企业不能使用相同用户名。

但实际企业系统中，A 公司和 B 公司都可能有一个叫 admin 的管理员。

所以本项目采用：

```sql
UNIQUE (tenant_id, username)
```

它表示：

同一个租户内用户名不能重复，不同租户可以使用相同用户名。

邮箱也采用相同设计：

```sql
UNIQUE (tenant_id, email)
```

查询用户时也必须带上租户条件：

```sql
SELECT *
FROM users
WHERE tenant_id = :tenant_id
  AND username = :username;
```

这就是多租户系统中非常重要的设计原则：

**用户身份不能脱离租户上下文。**

#### 4.2.3 六张核心数据表

本项目建立了六张表。

| 表               | 职责         |
| ---------------- | ------------ |
| tenants          | 租户信息     |
| users            | 用户信息     |
| roles            | 角色信息     |
| permissions      | 权限目录     |
| user_roles       | 用户角色关联 |
| role_permissions | 角色权限关联 |

下面分别分析。

#### 4.2.4 tenants：租户表

租户表表示一个企业或组织。

核心字段：

| 字段       | 类型示意  | 说明     |
| ---------- | --------- | -------- |
| id         | UUID      | 租户主键 |
| name       | VARCHAR   | 租户名称 |
| code       | VARCHAR   | 租户编码 |
| is_active  | BOOLEAN   | 是否启用 |
| created_at | TIMESTAMP | 创建时间 |
| updated_at | TIMESTAMP | 更新时间 |

其中 code 是企业登录时使用的租户标识。

例如：

```text
tenant_code = demo-company
```

为什么不直接让用户输入 tenant_id？

因为 UUID 通常不适合作为普通用户需要记忆和输入的登录标识。

租户编码更适合业务交互。

但要注意：

tenant_code 只是用于定位租户的业务标识，不是安全凭证。

不能因为用户提交了某个租户编码，就认为用户有权访问该租户。

#### 4.2.5 users：用户表

用户表保存租户中的用户。

核心字段：

| 字段       | 说明            |
| ---------- | --------------- |
| id         | 用户 UUID       |
| tenant_id  | 所属租户        |
| username   | 用户名          |
| email      | 邮箱            |
| password   | Argon2 密码哈希 |
| is_active  | 是否启用        |
| created_at | 创建时间        |
| updated_at | 更新时间        |

本项目的 password 字段存储的是密码哈希。

例如：

```text
$argon2id$...
```

它不是用户输入的原始密码。

另外，users 表需要：

```sql
UNIQUE (tenant_id, id)
```

这里可能会产生疑问：

id 本身已经是主键，为什么还要增加一个包含 tenant_id 的唯一约束？

原因是后面需要建立复合外键。

PostgreSQL 的外键引用目标必须是主键或者具有唯一约束的列组合。

即使 id 单独唯一，数据库也不会因此自动认为 `(tenant_id, id)` 这个列组合已经声明为唯一约束。

因此需要显式声明：

```sql
UNIQUE (tenant_id, id)
```

这是我们实际建表时遇到的一个问题。

#### 4.2.6 roles：角色表

角色表表示用户在企业中的身份类型。

本项目初始化了四个角色：

| 角色编码   | 业务含义 |
| ---------- | -------- |
| customer   | 客户     |
| agent      | 客服     |
| supervisor | 主管     |
| admin      | 管理员   |

为什么角色需要 tenant_id？

因为不同企业可能有不同的角色体系。

例如：

A 公司可能有：

- customer
- agent
- supervisor
- admin

B 公司可能还需要：

- warehouse_manager
- finance_manager

因此角色应该归属于租户，而不是简单地作为所有企业共用的固定数据。

本项目使用：

```sql
UNIQUE (tenant_id, code)
```

确保同一个租户内角色编码唯一。

同时使用：

```sql
UNIQUE (tenant_id, id)
```

为后续复合外键提供引用目标。

#### 4.2.7 permissions：权限目录表

权限表示系统中可以执行的具体操作。

本项目初始化十个权限：

| 权限编码       | 业务含义     |
| -------------- | ------------ |
| ticket:read    | 读取工单     |
| ticket:create  | 创建工单     |
| ticket:update  | 修改工单     |
| ticket:delete  | 删除工单     |
| order:read     | 读取订单     |
| refund:create  | 创建退款申请 |
| refund:approve | 审批退款     |
| user:read      | 查看用户     |
| user:manage    | 管理用户     |
| role:manage    | 管理角色     |

为什么权限和角色要分开？

因为角色表示一组业务身份，而权限表示具体可以执行的操作。

例如：

客服角色可以拥有：

- ticket:read
- ticket:create
- ticket:update
- order:read
- refund:create

如果把权限直接写死在角色代码里，后期修改角色权限就必须修改业务代码。

采用数据库关联后，可以通过调整角色权限关系改变授权结果。

#### 4.2.8 user_roles：用户角色关联表

一个用户可能拥有多个角色，一个角色也可能属于多个用户。

因此用户和角色之间是多对多关系。

例如：

```text
用户 A
  |
  +-- 客服角色
  |
  +-- 主管角色
```

通过 user_roles 保存关联关系。

本项目使用：

```sql
PRIMARY KEY (tenant_id, user_id, role_id)
```

这意味着相同租户、相同用户和相同角色不能重复关联。

这里的 tenant_id 不只是冗余字段。

它还参与复合外键约束。

#### 4.2.9 为什么需要复合外键？

这是本节最重要的数据库设计知识之一。

假设数据库中：

```text
用户 U001 属于租户 T001
角色 R002 属于租户 T002
```

如果 user_roles 只使用：

```sql
FOREIGN KEY (user_id) REFERENCES users(id)
FOREIGN KEY (role_id) REFERENCES roles(id)
```

数据库只能保证：

- 用户 U001 存在。
- 角色 R002 存在。

但它不能保证用户和角色属于同一个租户。

这样就可能出现跨租户角色关联。

正确的设计需要：

```sql
FOREIGN KEY (tenant_id, user_id)
REFERENCES users (tenant_id, id)
```

以及：

```sql
FOREIGN KEY (tenant_id, role_id)
REFERENCES roles (tenant_id, id)
```

这样数据库不仅检查记录是否存在，还检查租户上下文是否一致。

可以理解为：

普通外键检查对象是否存在。

复合外键同时检查对象是否存在以及关联关系是否满足租户约束。

这属于数据库层面的防御措施。

#### 4.2.10 role_permissions：角色权限关联表

角色与权限也是多对多关系。

例如：

```text
agent
  |
  +-- ticket:read
  +-- ticket:create
  +-- ticket:update
  +-- order:read
  +-- refund:create
```

通过 role_permissions 建立关联。

联合主键：

```sql
PRIMARY KEY (role_id, permission_id)
```

防止重复分配权限。

本项目采用全局权限目录，因此 permission 不需要 tenant_id，而角色本身属于租户。

#### 4.2.11 本项目的角色权限分配

初始化后，四个角色分配权限数量如下：

| 角色       | 权限数量 |
| ---------- | -------: |
| customer   |        3 |
| agent      |        5 |
| supervisor |        6 |
| admin      |       10 |

注意：权限数量只是当前初始化结果，不代表角色权限设计必须采用固定数量。

#### 4.2.12 数据库设计的关键经验

1. 多租户表通常需要 tenant_id。
2. 唯一约束需要考虑租户范围。
3. 关联表需要防止跨租户关联。
4. 外键约束不能完全代替业务层租户过滤。
5. 权限编码应保持稳定，避免随意修改。
6. 不应该把所有权限判断都写成角色名称判断。

### 4.3 SQLAlchemy 2.x ORM

#### 4.3.1 什么是 ORM？

ORM 是 Object Relational Mapping，即对象关系映射。

它的作用是把数据库中的表和记录映射成 Python 对象。

不使用 ORM 时，查询用户可能需要手动执行 SQL：

```python
result = await session.execute(
    text("SELECT * FROM users WHERE id = :user_id"),
    {"user_id": user_id},
)
```

使用 ORM 后，可以写：

```python
user = await session.get(User, user_id)
```

ORM 帮助我们处理：

- 数据库表与 Python 类之间的映射。
- 数据库字段与对象属性之间的映射。
- 对象之间的关联。
- SQL 语句生成。
- 数据库结果转换。

但 ORM 并不是数据库本身。

最终数据仍然由 PostgreSQL 存储和管理。

#### 4.3.2 DeclarativeBase

SQLAlchemy 2.x 使用 DeclarativeBase 建立 ORM 模型的统一基类。

示例：

```python
from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    pass
```

其他模型继承 Base：

```python
class User(Base):
    __tablename__ = "users"
```

为什么需要统一 Base？

因为 Base 会维护模型对应的 Metadata。

Metadata 保存所有已经注册的表结构信息。

例如：

```python
Base.metadata.tables
```

可以查看当前注册的数据库表。

本项目通过统一 Base 管理六个模型，供 Alembic 获取数据库结构信息。

#### 4.3.3 Mapped 与 mapped_column

SQLAlchemy 2.x 推荐使用类型注解式 ORM。

示例：

```python
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy import String


class Tenant(Base):
    __tablename__ = "tenants"

    name: Mapped[str] = mapped_column(String(100))
```

其中：

- Mapped[str] 表示 Python 属性对应的类型。
- mapped_column() 用来定义数据库列。
- String(100) 表示数据库字符串字段类型。

与旧版 ORM 相比，2.x 类型注解更加明确，也更适合现代 Python 类型检查工具。

#### 4.3.4 relationship 的作用

relationship 用来描述 ORM 对象之间的关系。

例如：

```python
user.roles
```

可以访问用户关联的角色。

它描述的是 Python 对象之间如何关联，不等于数据库外键。

数据库外键通过 ForeignKey 或 ForeignKeyConstraint 建立。

这两个概念不能混淆：

| 概念         | 作用                 |
| ------------ | -------------------- |
| ForeignKey   | 数据库层面的引用约束 |
| relationship | ORM 层面的对象关系   |

只建立 relationship 而不建立外键，并不能保证数据库数据完整性。

#### 4.3.5 多对多关系

本项目包含两组多对多关系：

```text
User <--> Role
Role <--> Permission
```

用户与角色通过 user_roles 关联。

角色与权限通过 role_permissions 关联。

ORM 中可以通过 secondary 指定中间关联表。

示意：

```python
roles = relationship(
    secondary="user_roles",
    back_populates="users",
)
```

实际项目还需要根据模型关系和关联表结构设置完整的 relationship。

#### 4.3.6 Mapper 配置

SQLAlchemy 在配置 ORM 映射关系时，需要检查：

- 模型是否存在。
- 表名是否正确。
- 外键是否能够解析。
- relationship 是否有正确的关联目标。
- 多对多中间表是否正确。

本项目曾经遇到关联表名称写错的问题。

正确表名是：

```text
role_permissions
```

如果模型 relationship 引用了错误的表名，可能导致 Mapper 配置失败。

因此 ORM 模型创建完成后，应主动执行 Mapper 配置检查，而不是等到业务接口第一次运行才发现问题。

#### 4.3.7 ORM 与 Alembic 的关系

ORM 模型负责描述数据库结构。

Alembic 读取 Base.metadata，比较当前数据库结构和 ORM 定义。

因此：

如果模型没有被导入，Metadata 就可能没有对应的表。

如果 Metadata 没有注册完整，Alembic 也无法正确检测模型变化。

这也是为什么本项目需要确保六个模型都在统一 Base 下注册。

### 4.4 SQLAlchemy 异步数据库连接与事务

#### 4.4.1 Engine 是什么？

Engine 是 SQLAlchemy 与数据库交互的核心入口。

它负责：

- 管理数据库连接。
- 管理连接池。
- 建立数据库连接。
- 提供执行 SQL 的基础设施。

项目使用：

```python
engine = create_async_engine(
    settings.DATABASE_URL,
    echo=True,
    pool_pre_ping=True,
)
```

参数解释：

| 参数               | 含义                       |
| ------------------ | -------------------------- |
| DATABASE_URL       | 数据库连接地址             |
| echo=True          | 输出 SQL 日志              |
| pool_pre_ping=True | 使用连接前检查连接是否可用 |

echo=True 适合本地开发排查问题。

生产环境通常需要控制 SQL 日志输出，避免日志量过大或意外记录敏感信息。

pool_pre_ping 可以帮助识别连接池中已经失效的连接。

#### 4.4.2 AsyncSession 是什么？

AsyncSession 是异步数据库 Session。

可以把它理解为一次数据库交互过程中使用的工作单元。

它负责：

- 执行查询。
- 跟踪 ORM 对象状态。
- 管理事务。
- 提交变更。
- 回滚变更。

本项目使用：

```python
AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)
```

几个重要参数：

**bind**

指定 Session 使用哪个 Engine。

**class_**

指定创建的 Session 类型。

**expire_on_commit=False**

提交事务后，不自动将 ORM 对象属性全部标记为过期。

**autoflush=False**

执行查询之前，不自动 flush 当前 Session 中所有待处理的变更。

注意：autoflush=False 不代表永远不会 flush。手动调用 flush() 或 commit() 时仍然可能触发数据库写入。

#### 4.4.3 get_db 数据库依赖

本项目通过 FastAPI 依赖注入提供数据库 Session。

结构：

```python
async def get_db():
    async with AsyncSessionLocal() as session:
        yield session
```

它的执行过程：

1. FastAPI 接收到请求。
2. 解析接口需要的 Depends(get_db)。
3. 创建 AsyncSession。
4. 将 Session 提供给接口和依赖函数。
5. 接口执行数据库操作。
6. 请求处理结束。
7. 退出 async with，释放 Session。

Session 生命周期通常与一次请求关联。

不要把一个 AsyncSession 作为全局变量供所有请求共同使用。

AsyncSession 不是可以随意并发共享的对象。

#### 4.4.4 flush、commit、rollback

这是 SQLAlchemy 必须掌握的三个操作。

**flush**

将当前 Session 中待处理的变更发送到数据库。

例如：

```python
db.add(user)
await db.flush()
```

flush 后，数据库可能已经执行 INSERT，但事务尚未提交。

它常用于：

- 提前触发唯一约束检查。
- 获取数据库生成的值。
- 在同一个事务中继续使用新记录。

**commit**

提交事务。

```python
await db.commit()
```

提交成功后，事务中的变更正式生效。

**rollback**

回滚事务。

```python
await db.rollback()
```

当事务失败时，可以撤销当前事务中的未提交变更。

三者不能混为一谈：

| 操作     | 作用               |
| -------- | ------------------ |
| flush    | 将变更发送到数据库 |
| commit   | 提交事务           |
| rollback | 回滚事务           |

#### 4.4.5 SQLAlchemy autobegin

本项目实际遇到过事务已经开启的错误。

原因与 SQLAlchemy 的 autobegin 有关。

SQLAlchemy Session 在执行某些数据库操作时，会自动开始事务。

例如：

```python
user = await db.get(User, user_id)
```

执行查询时，Session 可能已经进入事务状态。

如果后面又直接调用：

```python
async with db.begin():
    ...
```

就可能出现事务已经开启的异常。

因此不能认为每次业务操作都可以无条件套一个 session.begin()。

需要明确：

- 哪一层负责事务开启？
- 哪一层负责 commit？
- 哪一层负责 rollback？
- Service 是否允许调用者传入已经开启事务的 Session？

本项目实践中通过明确 Session 和事务使用方式，解决了重复开启事务的问题。

工程建议：

对于简单业务，可以由 Service 统一负责提交和回滚。

对于需要组合多个 Service 的复杂业务，可以由更上层的业务流程统一管理事务。

关键是明确事务所有权，避免多层重复管理。

#### 4.4.6 连接池与 Session 的区别

| 对象              | 主要职责                 |
| ----------------- | ------------------------ |
| Engine            | 数据库访问入口           |
| Connection Pool   | 复用数据库连接           |
| Connection        | 实际数据库连接           |
| Session           | ORM 对象与事务工作单元   |
| AsyncSessionLocal | 创建 AsyncSession 的工厂 |

Engine 通常在应用生命周期中长期存在。

Session 则通常在请求或业务操作范围内创建和关闭。

不能把 Engine 和 Session 当成同一种对象。

### 4.5 Alembic 数据库迁移

#### 4.5.1 为什么需要 Alembic？

开发过程中，数据库结构会不断变化。

例如：

第一版 users 表只有：

```text
id
username
password
```

第二版增加：

```text
tenant_id
email
is_active
```

如果每次都手动修改数据库，容易出现：

- 开发环境与测试环境结构不一致。
- 不知道某张表什么时候增加了字段。
- 新成员无法快速建立相同数据库。
- 无法追踪数据库结构变化。

Alembic 就是用于管理数据库结构版本的工具。

它可以把数据库结构变化保存为迁移脚本。

#### 4.5.2 Alembic 的基本概念

| 概念      | 含义                      |
| --------- | ------------------------- |
| revision  | 生成迁移版本              |
| upgrade   | 应用迁移                  |
| downgrade | 回退迁移                  |
| stamp     | 标记当前数据库版本        |
| current   | 查看当前迁移版本          |
| history   | 查看迁移历史              |
| check     | 检查 ORM 与数据库结构差异 |

#### 4.5.3 初始化 Alembic

本项目使用异步模板：

```bash
uv run alembic init -t async migrations
```

生成 migrations 目录及相关配置文件。

#### 4.5.4 target_metadata

Alembic 需要知道项目当前定义了哪些数据库表。

因此需要在 env.py 中配置：

```python
target_metadata = Base.metadata
```

其中 Base.metadata 保存所有已注册的 ORM 表结构。

这里最容易出现的问题：

只导入 Base，但没有导入实际模型。

这样模型对应的表可能根本没有注册到 Metadata。

所以必须确保模型模块已经导入。

本项目通过检查 Metadata 中的六张表，确认模型注册正常。

#### 4.5.5 为什么 Alembic 曾经检测不到表？

本项目实际排查过 Metadata 注册问题。

排查思路：

1. 检查 Base 是否为统一实例。
2. 检查六个模型是否都继承该 Base。
3. 检查模型模块是否被导入。
4. 检查 target_metadata 是否指向 Base.metadata。
5. 检查表名是否正确。
6. 执行 alembic check 验证。

最终六张表均成功注册。

#### 4.5.6 Baseline 迁移

Baseline 是项目最初建立数据库结构时使用的基础迁移版本。

本项目生成：

```text
003bc1157e68_baseline_initial_schema.py
```

它用于描述最初六张核心表的结构。

当数据库已经存在对应结构，而迁移历史尚未建立时，需要谨慎处理迁移状态。

本项目使用 stamp 标记数据库当前版本，避免重复执行已经存在的建表操作。

注意：

stamp 只更新 Alembic 版本记录，不会自动执行迁移脚本中的建表操作。

因此只有在确认数据库结构已经与对应版本一致时，才能使用 stamp。

#### 4.5.7 Alembic 验证结果

本项目执行：

```bash
uv run alembic check
```

结果：

```text
No new upgrade operations detected.
```

表示当前模型 Metadata 与数据库结构之间没有 Alembic 识别出的待迁移变化。

另外：

```bash
uv run alembic current
uv run alembic history
```

用于确认当前迁移版本和迁移历史。

### 4.6 密码安全与 Argon2

#### 4.6.1 为什么不能存储明文密码？

假设数据库中存储：

```text
username = admin
password = 123456
```

一旦数据库泄露，攻击者就可以直接获得用户密码。

更严重的是，用户可能在其他网站重复使用相同密码。

因此密码不能以明文形式保存。

#### 4.6.2 哈希和加密的区别

| 对比             | 加密                       | 哈希                 |
| ---------------- | -------------------------- | -------------------- |
| 是否可逆         | 通常可以                   | 不应设计为可逆       |
| 是否需要解密密钥 | 需要                       | 不需要解密密钥       |
| 主要用途         | 保护可恢复的数据           | 验证数据一致性或密码 |
| 密码存储         | 不适合直接使用普通加密代替 | 使用专门密码哈希算法 |

密码验证不需要知道用户原始密码是什么。

只需要判断用户提交的密码是否与数据库中的哈希匹配。

#### 4.6.3 什么是盐？

Salt 是密码哈希过程中的随机数据。

它的作用是避免相同密码产生完全相同的存储结果。

例如两个用户都使用：

```text
password123
```

由于随机盐不同，生成的密码哈希通常不同。

这样可以增加预计算攻击的难度。

#### 4.6.4 为什么使用 Argon2？

本项目使用：

```text
pwdlib[argon2]
```

Argon2 是专门用于密码哈希的算法。

它具有可配置的计算成本和内存成本。

相比直接使用 SHA256 等通用哈希算法，Argon2 更适合密码存储。

#### 4.6.5 密码哈希实现

本项目核心实现：

```python
from pwdlib import PasswordHash

password_hash = PasswordHash.recommended()


def hash_password(plain_password: str) -> str:
    return password_hash.hash(plain_password)


def verify_password(
    plain_password: str,
    hashed_password: str,
) -> bool:
    return password_hash.verify(
        plain_password,
        hashed_password,
    )
```

两个函数分别负责：

hash_password：

将用户提交的原始密码转换为哈希字符串。

verify_password：

验证用户输入的密码是否匹配已有哈希。

注册时调用 hash_password。

登录时调用 verify_password。

不能通过直接比较两个哈希字符串来验证密码，因为每次哈希可能使用不同的随机盐。

#### 4.6.6 密码安全注意事项

1. 不保存明文密码。
2. 不在日志中输出密码。
3. 不在 API 响应中返回密码哈希。
4. 不通过普通 SHA256 代替 Argon2。
5. 密码验证失败时不要返回过多内部信息。
6. 生产环境应设置合理的密码长度和复杂度策略。
7. 对登录接口增加限流和暴力破解防护。

### 4.7 JWT 原理与实现

#### 4.7.1 什么是 JWT？

JWT 全称 JSON Web Token。

它是一种用于在不同系统之间传递声明信息的 Token 格式。

用户登录成功后，服务端可以签发 JWT。

客户端在后续请求中携带 JWT，服务端通过验证 Token 来识别用户身份。

#### 4.7.2 JWT 的组成

JWT 通常由三部分组成：

```text
Header.Payload.Signature
```

**Header**

声明 Token 类型和签名算法。

**Payload**

保存业务声明，例如：

```json
{
  "sub": "用户 UUID",
  "tenant_id": "租户 UUID",
  "exp": 1799999999
}
```

**Signature**

用于验证 Token 是否被篡改。

#### 4.7.3 JWT 不是加密数据

JWT 的 Payload 默认只是 Base64URL 编码。

任何拿到 Token 的人都可以解码查看 Payload。

因此：

不要将密码、银行卡信息等敏感数据放入 JWT。

签名的作用是验证内容完整性，不是隐藏内容。

#### 4.7.4 本项目的 JWT 配置

本项目 Settings 包含：

- JWT_SECRET_KEY
- JWT_ALGORITHM
- JWT_ACCESS_TOKEN_EXPIRE_MINUTES

其中：

JWT_SECRET_KEY 用于签名和验证。

JWT_ALGORITHM 指定算法。

JWT_ACCESS_TOKEN_EXPIRE_MINUTES 指定访问 Token 的有效时间。

密钥必须通过安全配置管理，不能提交真实生产密钥到 Git。

#### 4.7.5 JWT 签发

本项目实现：

```python
from datetime import UTC, datetime, timedelta
import jwt

from app.core.config import settings


def create_access_token(
    user_id: str,
    tenant_id: str,
) -> str:
    now = datetime.now(UTC)

    expires = now + timedelta(
        minutes=settings.JWT_ACCESS_TOKEN_EXPIRE_MINUTES
    )

    payload = {
        "sub": user_id,
        "tenant_id": tenant_id,
        "exp": expires,
    }

    return jwt.encode(
        payload,
        settings.JWT_SECRET_KEY,
        algorithm=settings.JWT_ALGORITHM,
    )
```

执行过程：

1. 获取当前 UTC 时间。
2. 计算 Token 过期时间。
3. 创建 Payload。
4. 将用户 ID 放入 sub。
5. 将租户 ID 放入 tenant_id。
6. 将过期时间放入 exp。
7. 使用密钥和指定算法签名。
8. 返回 Token 字符串。

为什么使用 UTC？

因为系统可能部署在不同国家或地区。

统一使用 UTC 可以避免服务器时区差异造成的时间问题。

#### 4.7.6 JWT 验证

本项目实现：

```python
def decode_access_token(token: str) -> dict | None:
    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
            options={
                "require": [
                    "sub",
                    "tenant_id",
                    "exp",
                ],
            },
        )

        return payload

    except jwt.InvalidTokenError:
        return None
```

核心过程：

1. 使用服务器密钥验证签名。
2. 检查允许的算法。
3. 检查过期时间。
4. 要求 sub、tenant_id、exp 必须存在。
5. 验证通过后返回 Payload。
6. 验证失败返回 None。

为什么 algorithms 要明确指定？

不能盲目信任 Token 自己声明的算法。

服务器应该明确规定允许使用哪些算法。

#### 4.7.7 为什么 JWT 有效不代表用户有效？

这是企业级认证系统最重要的设计之一。

假设：

1. 用户今天登录。
2. 服务端签发一个有效期为 30 分钟的 JWT。
3. 5 分钟后，管理员停用了该用户。
4. 用户手中仍然保存原来的 Token。

如果系统只验证 JWT 签名和过期时间，用户仍然可以继续访问。

所以本项目采用：

JWT 验证 + 数据库用户状态检查。

即使 JWT 有效，也必须检查数据库中的用户和租户状态。

#### 4.7.8 JWT 的撤销问题

JWT 的一个特点是，服务端可以在不查询 Session 存储的情况下验证 Token。

但这也带来一个问题：

如果 Token 尚未过期，如何立即撤销？

常见解决方案：

1. 数据库检查用户状态。
2. Token 黑名单。
3. Token 版本号。
4. 短有效期 Access Token。
5. Refresh Token 轮换。

本项目目前通过数据库检查用户和租户状态，保证停用用户和租户后原 Token 不能继续通过认证。

尚未实现完整的 Refresh Token 和 Token 黑名单机制，不能将其视为本节已完成的功能。

### 4.8 FastAPI 用户注册与登录

#### 4.8.1 分层设计

企业后端不应该把所有业务逻辑都堆在 API 路由函数中。

本项目采用分层思路：

```text
API Router
    |
    v
Service
    |
    v
Database / ORM
    |
    v
PostgreSQL
```

各层职责：

**Router**

负责接收 HTTP 请求、调用业务服务、返回响应。

**Schema**

负责请求参数和响应数据结构校验。

**Service**

负责具体业务逻辑，例如注册、登录、权限查询。

**ORM Model**

负责数据库对象映射。

这样可以降低模块之间的耦合。

#### 4.8.2 Pydantic Schema 的作用

Schema 用于约束接口输入和输出。

例如注册请求包含：

- tenant_code
- username
- email
- password

Pydantic 可以负责：

- 字段类型校验。
- 必填字段校验。
- 格式校验。
- 长度校验。

Schema 不等于数据库模型。

请求 Schema 描述 API 接受什么数据。

ORM Model 描述数据库中如何存储数据。

两者应根据职责分别设计。

#### 4.8.3 用户注册流程

注册流程：

```text
POST /api/v1/auth/register
          |
          v
验证请求 Schema
          |
          v
根据 tenant_code 查询租户
          |
          v
检查租户是否启用
          |
          v
检查用户名和邮箱
          |
          v
Argon2 密码哈希
          |
          v
创建 User
          |
          v
提交数据库事务
          |
          v
返回用户信息
```

这里有一个重要的安全要求：

用户注册接口不能直接信任客户端提供的 tenant_id。

应该根据租户编码查询真实租户，再由服务端决定新用户的 tenant_id。

#### 4.8.4 重复注册处理

本项目通过数据库唯一约束和业务层检查共同防止重复注册。

例如：

```sql
UNIQUE (tenant_id, username)
```

业务层可以提前查询是否存在。

但不能只依赖提前查询。

因为两个并发请求可能同时检查到用户名不存在，然后同时尝试插入。

因此最终必须由数据库唯一约束兜底。

本项目现有业务 Service 对重复用户名抛出 ValueError，API 返回 400。

测试中兼容 400 或 409，是为了匹配当前接口契约，而不是为了强制修改业务代码。

生产项目应统一异常类型和 HTTP 状态码约定。

#### 4.8.5 登录流程

```text
POST /api/v1/auth/login
          |
          v
验证登录请求
          |
          v
查询租户
          |
          v
查询租户下用户
          |
          v
验证密码哈希
          |
          v
检查用户状态
          |
          v
检查租户状态
          |
          v
创建 JWT
          |
          v
返回 access_token
```

成功响应包含：

```json
{
  "access_token": "JWT_TOKEN",
  "token_type": "bearer"
}
```

实际响应字段以项目中的 Login Response Schema 为准。

注意：

不能在登录响应中返回用户密码或密码哈希。

#### 4.8.6 错误处理

登录失败可能来自：

- 租户不存在。
- 用户不存在。
- 密码错误。
- 用户被停用。
- 租户被停用。

对外返回错误时应避免泄露过多内部信息。

例如，不应该随意向客户端暴露数据库异常、SQL 语句或密码哈希。

### 4.9 FastAPI Depends 与身份认证

#### 4.9.1 什么是 Depends？

Depends 是 FastAPI 的依赖注入机制。

它允许接口声明自己需要哪些依赖，由 FastAPI 负责解析和调用。

例如：

```python
async def get_user(
    db=Depends(get_db),
):
    ...
```

这里表示 get_user 需要一个数据库 Session。

FastAPI 会调用 get_db，并将结果传入 get_user。

依赖注入的优点：

1. 减少重复代码。
2. 统一资源管理。
3. 方便测试替换依赖。
4. 方便构建认证和权限依赖链。

#### 4.9.2 OAuth2PasswordBearer 的作用

本项目使用：

```python
oauth2_scheme = OAuth2PasswordBearer(
    tokenUrl="/api/v1/auth/login"
)
```

它的主要职责是从请求头提取 Bearer Token。

例如：

```text
Authorization: Bearer eyJ...
```

它不会自动：

- 验证 JWT 签名。
- 检查 JWT 是否过期。
- 查询用户。
- 检查租户状态。
- 检查用户权限。

这些工作需要由后续依赖完成。

这是一个容易被误解的地方。

#### 4.9.3 get_current_user

当前用户依赖是认证系统的核心。

逻辑：

```text
请求进入
   |
   v
OAuth2PasswordBearer
   |
   v
提取 Token
   |
   v
decode_access_token
   |
   v
获取 sub 和 tenant_id
   |
   v
联合查询 User 和 Tenant
   |
   v
检查用户状态
   |
   v
检查租户状态
   |
   v
返回当前用户
```

如果发生以下情况：

- 没有 Token。
- Token 无效。
- Token 过期。
- Token 被篡改。
- 用户不存在。
- 用户不属于 Token 声明的租户。
- 用户已停用。
- 租户已停用。

认证应当失败。

#### 4.9.4 认证依赖的复用

其他业务接口可以通过 Depends(get_current_user) 获取当前用户。

例如：

```python
@router.get("/me")
async def get_me(
    current_user=Depends(get_current_user),
):
    return current_user
```

这样每个业务接口不需要重复实现 JWT 解析和用户查询。

#### 4.9.5 401 与 403

这是面试中经常出现的问题。

| 状态码           | 含义               | 示例                   |
| ---------------- | ------------------ | ---------------------- |
| 401 Unauthorized | 未通过身份认证     | Token 无效或过期       |
| 403 Forbidden    | 已认证，但没有权限 | 用户没有 ticket:delete |

判断原则：

先确认用户身份，再判断用户是否有权执行操作。

### 4.10 RBAC 权限系统

#### 4.10.1 什么是 RBAC？

RBAC 全称 Role-Based Access Control。

中文是基于角色的访问控制。

它不是直接给每个用户写死权限，而是通过角色间接管理权限。

例如：

```text
用户 A
  |
  v
客服角色
  |
  +-- ticket:read
  +-- ticket:create
  +-- ticket:update
  +-- order:read
  +-- refund:create
```

如果管理员调整客服角色权限，那么拥有客服角色的用户就会受到相应影响。

#### 4.10.2 为什么不直接判断角色名称？

一种简单但不推荐的写法：

```python
if user.role == "admin":
    ...
```

问题：

1. 业务代码与角色名称强耦合。
2. 角色变化需要修改代码。
3. 不方便为不同企业定制角色。
4. 难以管理细粒度权限。

更好的方式是检查权限编码：

```text
ticket:read
ticket:create
refund:approve
```

这样业务接口只关心需要什么权限，不需要知道用户属于哪个角色。

#### 4.10.3 权限查询过程

本项目实现：

```python
get_user_permissions(
    db,
    user_id,
    tenant_id,
)
```

查询过程：

```text
User
  |
  v
UserRole
  |
  v
Role
  |
  v
RolePermission
  |
  v
Permission
  |
  v
permission.code
```

最终得到用户拥有的权限集合。

例如：

```python
{
    "ticket:read",
    "ticket:create",
    "refund:create",
}
```

这里使用 distinct 的原因是：

一个用户可能拥有多个角色，而不同角色可能拥有相同权限。

如果不去重，查询结果可能出现重复权限。

#### 4.10.4 require_permission

本项目通过：

```python
require_permission(permission)
```

创建权限依赖。

其工作过程：

1. 获取数据库 Session。
2. 获取当前用户。
3. 查询当前用户权限。
4. 判断是否包含指定权限。
5. 有权限则继续执行。
6. 无权限则返回 403。

示意：

```python
@router.get("/tickets")
async def read_tickets(
    current_user=Depends(
        require_permission("ticket:read")
    ),
):
    ...
```

注意：这是依赖使用方式的示意，具体参数和路由结构以项目实际实现为准。

#### 4.10.5 为什么 RBAC 还不够？

RBAC 解决的是操作权限问题。

但企业业务中还存在数据范围问题。

例如：

两个客服都有 ticket:read 权限。

客服 A 只能查看自己负责的工单。

客服 B 只能查看自己负责的工单。

即使两人都有 ticket:read，也不意味着可以读取所有租户、所有客户的工单。

因此需要区分：

- 功能权限：能不能执行某类操作。
- 数据权限：能够访问哪些数据。

后续工单业务系统需要在 RBAC 基础上增加数据范围检查。

### 4.11 多租户安全边界

#### 4.11.1 为什么 Token 中需要 tenant_id？

因为后端需要知道当前用户所属的租户。

本项目将 tenant_id 放入 JWT Payload。

登录成功时由服务端签发。

后续请求中，服务端验证 Token 后提取 tenant_id。

这使租户上下文不需要由客户端每次随意指定。

#### 4.11.2 为什么不能相信客户端提交的 tenant_id？

假设用户属于：

```text
tenant_id = T001
```

客户端请求时主动提交：

```text
tenant_id = T002
```

如果后端直接使用客户端传来的 tenant_id 查询数据，就可能造成跨租户访问。

正确方式：

以经过签名验证的 Token 中的身份声明作为可信上下文，并进一步验证用户确实属于这个租户。

#### 4.11.3 Token 中的租户身份不匹配

本项目增加了：

```
test_me_with_wrong_tenant_id
```

测试构造一个签名有效的 JWT：

- sub 使用真实测试用户 ID。
- tenant_id 使用错误的租户 ID。
- exp 设置为未来时间。
- 使用真实项目密钥签名。

这不是篡改 Token。

它是一个签名有效，但身份声明与数据库实际关系不匹配的 Token。

预期：

```text
401 Unauthorized
```

这个测试说明：

不能只验证 JWT 签名，还必须验证数据库中的用户和租户关系。

#### 4.11.4 用户停用

本项目增加：

```
test_me_with_inactive_user
```

测试过程：

1. 获取测试用户。
2. 将 is_active 设置为 False。
3. 提交数据库事务。
4. 使用原来的有效 Token 请求 `/api/v1/users/me`。
5. 断言返回 401。

这个测试验证：

用户停用后，之前签发的 Token 不能继续访问。

#### 4.11.5 租户停用

本项目增加：

```
test_me_with_inactive_tenant
```

测试过程：

1. 获取测试用户所属租户。
2. 将租户 is_active 设置为 False。
3. 提交数据库事务。
4. 使用原来的有效 Token 请求接口。
5. 断言返回 401。

这说明：

租户被停用后，该租户下的用户也无法继续访问受保护接口。

#### 4.11.6 三层租户安全保护

本项目目前采用的安全思路：

第一层：JWT 身份声明。

Token 中包含 user_id 和 tenant_id。

第二层：数据库身份关系验证。

联合检查用户和租户的真实关系。

第三层：业务数据租户过滤。

后续查询工单、订单、退款时，还必须限制 tenant_id。

注意：本节已经完成前两层认证相关实践，第三层将在后续售后工单业务系统中继续落实。

### 4.12 pytest 自动化测试体系

#### 4.12.1 为什么需要自动化测试？

开发过程中，功能正常不代表后续修改不会破坏功能。

例如：

原本用户只能访问自己租户的数据。

后续开发新接口时，开发人员忘记添加 tenant_id 条件，就可能出现跨租户访问。

如果没有自动化测试，这种问题可能直到线上才被发现。

因此需要通过 pytest 把重要业务规则固定下来。

#### 4.12.2 测试依赖

本项目安装：

```bash
uv add --dev pytest pytest-asyncio httpx
```

三个主要依赖：

| 依赖           | 作用             |
| -------------- | ---------------- |
| pytest         | 测试框架         |
| pytest-asyncio | 支持 async 测试  |
| httpx          | 异步 HTTP 客户端 |

#### 4.12.3 测试目录结构

```text
backend/
├── tests/
│   ├── __init__.py
│   ├── conftest.py
│   ├── fixtures/
│   │   ├── __init__.py
│   │   ├── database.py
│   │   └── auth.py
│   ├── test_basic.py
│   ├── test_api.py
│   └── test_auth.py
```

目录职责：

**conftest.py**

集中注册和管理测试 Fixtures。

**fixtures/database.py**

负责测试数据库连接、租户和数据库相关 Fixtures。

**fixtures/auth.py**

负责用户和 Token 等认证测试 Fixtures。

**test_api.py**

测试基础 API 和数据库连接。

**test_auth.py**

测试认证、注册、登录和 RBAC。

#### 4.12.4 Fixture 是什么？

Fixture 是 pytest 提供的测试资源管理机制。

可以把它理解为：

测试开始前准备数据，测试完成后清理数据。

例如：

```python
@pytest.fixture
async def test_user():
    ...
    yield user
    ...
```

yield 之前是准备阶段。

yield 返回测试需要使用的数据。

yield 之后是清理阶段。

这样多个测试就不需要重复编写用户创建和删除逻辑。

#### 4.12.5 conftest.py

本项目通过：

```python
pytest_plugins = [
    "tests.fixtures.database",
    "tests.fixtures.auth",
]
```

注册测试 Fixture 模块。

这样其他测试文件就可以直接使用对应 Fixture。

不需要在每个测试文件中重复导入 Fixture。

#### 4.12.6 为什么需要独立测试数据库？

本项目使用：

```text
Development DB: after_sales_agent
Test DB: after_sales_agent_test
```

原因：

测试可能创建、修改、删除大量数据。

如果测试直接操作开发数据库，可能造成开发数据污染。

独立测试数据库可以：

1. 隔离测试数据。
2. 避免误删开发数据。
3. 保证测试环境可重复。
4. 方便自动化执行。

本项目通过：

```python
settings.TEST_DATABASE_URL
```

配置测试数据库连接。

并通过测试确认：

```text
current_database = after_sales_agent_test
```

#### 4.12.7 测试数据库表初始化

测试数据库最初没有表结构。

本项目通过 ORM Metadata 创建测试表：

```python
async with engine.begin() as conn:
    await conn.run_sync(
        Base.metadata.create_all
    )
```

这里：

- engine.begin() 创建数据库连接上下文和事务。
- run_sync() 用于在异步连接中执行同步风格的 SQLAlchemy 元数据操作。
- create_all() 根据 Metadata 创建不存在的表。

注意：

测试环境使用 create_all 初始化表，不等于生产环境应该用 create_all 替代 Alembic。

生产数据库结构仍然应该由 Alembic 迁移管理。

#### 4.12.8 异步测试

测试函数使用：

```python
@pytest.mark.asyncio
async def test_something():
    ...
```

pytest-asyncio 负责提供事件循环来执行异步测试。

本项目曾经遇到：

```text
requested an async fixture 'client',
with no plugin or hook that handled it
```

原因是异步 Fixture 与 pytest-asyncio 的处理配置不匹配。

后续还遇到事件循环生命周期问题。

最终通过统一事件循环配置，并在测试数据库引擎中使用 NullPool 解决了相关问题。

#### 4.12.9 为什么测试中使用 NullPool？

普通连接池会复用数据库连接。

但异步测试可能涉及不同测试函数、不同事件循环。

如果连接池中的连接与事件循环生命周期不匹配，就可能出现事件循环相关异常。

NullPool 不保留连接池中的空闲连接。

这使测试中的连接生命周期更加简单。

注意：

NullPool 是本项目测试环境为解决连接生命周期问题采取的选择，不代表生产环境也应该使用 NullPool。

生产环境需要根据连接数量、并发量和数据库连接限制设计连接池。

#### 4.12.10 测试数据清理与外键顺序

本项目使用租户、用户和角色关联等数据。

删除测试数据时必须考虑外键依赖。

例如：

```text
UserRole
   |
   v
User
   |
   v
Tenant
```

如果用户仍然存在 UserRole 关联，就直接删除用户，可能违反外键约束。

因此清理时先删除关联记录，再删除用户，最后删除租户。

这也是 Fixture teardown 的重要职责。

#### 4.12.11 为什么测试 Fixture 使用随机租户编码？

测试可能反复创建租户。

如果每次都使用固定 code：

```text
test-company
```

第二次测试就可能违反唯一约束。

因此本项目通过随机租户编码避免重复。

Fixture 需要返回测试所需的多个字段，例如：

```python
{
    "id": tenant_id,
    "code": tenant_code,
    "role_id": role_id,
}
```

这样测试可以通过：

```python
test_tenant["code"]
```

获取租户编码。

之前曾经遇到 UUID 被当成字典访问的问题，原因是 Fixture 只 yield 了 tenant_id，后续却使用了字典下标。

修复后统一返回字典结构。

### 4.13 本项目自动化测试清单

#### 4.13.1 基础 API 测试

| 测试                     | 验证内容                |
| ------------------------ | ----------------------- |
| test_health              | 健康检查接口            |
| test_database_connection | 测试数据库连接          |
| test_me_without_token    | 无 Token 访问受保护接口 |

#### 4.13.2 JWT 认证测试

| 测试                         | 验证内容     | 预期 |
| ---------------------------- | ------------ | ---- |
| test_me_with_valid_token     | 有效 Token   | 200  |
| test_me_with_invalid_token   | 无效 Token   | 401  |
| test_me_with_tampered_token  | 篡改 Token   | 401  |
| test_me_with_expired_token   | 过期 Token   | 401  |
| test_me_with_wrong_tenant_id | 错误租户身份 | 401  |

#### 4.13.3 用户注册与登录测试

| 测试                             | 验证内容             |
| -------------------------------- | -------------------- |
| test_register_success            | 注册成功             |
| test_register_duplicate_username | 重复注册被拒绝       |
| test_login_success               | 正确密码登录成功     |
| test_login_with_wrong_password   | 错误密码登录失败     |
| test_password_is_hashed          | 数据库不保存明文密码 |

#### 4.13.4 RBAC 测试

| 测试                                  | 验证内容         | 预期 |
| ------------------------------------- | ---------------- | ---- |
| test_ticket_read_with_permission      | 用户有读取权限   | 200  |
| test_ticket_delete_without_permission | 用户没有删除权限 | 403  |

#### 4.13.5 用户与租户停用测试

| 测试                         | 验证内容                | 预期 |
| ---------------------------- | ----------------------- | ---- |
| test_me_with_inactive_user   | 用户停用后原 Token 失效 | 401  |
| test_me_with_inactive_tenant | 租户停用后原 Token 失效 | 401  |

#### 4.13.6 基础测试

| 测试       | 验证内容         |
| ---------- | ---------------- |
| test_basic | 基础 pytest 运行 |

#### 4.13.7 最终测试结果

完整执行：

```bash
uv run pytest -v
```

最终结果：

```text
18 passed
```

测试通过比例：

```text
18 / 18
```

这意味着当前已编写的 18 项测试全部通过。

但需要注意：

测试通过只代表当前测试覆盖范围内的功能符合预期，不代表系统已经完成所有生产级安全测试。

### 4.14 完整认证与授权请求链路

前面分别介绍了数据库、JWT、FastAPI Depends 和 RBAC。

这一节把它们串起来。

#### 4.14.1 第一步：用户登录

客户端提交：

```json
{
  "tenant_code": "demo-company",
  "username": "agent01",
  "password": "用户输入的密码"
}
```

后端执行：

1. 验证请求格式。
2. 查询租户。
3. 根据租户和用户名查询用户。
4. 使用 Argon2 验证密码。
5. 检查用户与租户状态。
6. 创建 JWT。

#### 4.14.2 第二步：服务端签发 JWT

JWT Payload 包含：

```json
{
  "sub": "用户 UUID",
  "tenant_id": "租户 UUID",
  "exp": "过期时间"
}
```

服务端签名后返回 Token。

客户端保存 Token。

#### 4.14.3 第三步：客户端访问业务接口

客户端请求：

```http
GET /api/v1/users/me
Authorization: Bearer <access_token>
```

请求进入 FastAPI。

#### 4.14.4 第四步：提取 Token

OAuth2PasswordBearer 从 Authorization 请求头中提取 Token。

它不负责验签。

#### 4.14.5 第五步：验证 JWT

decode_access_token 检查：

- 签名。
- 算法。
- 过期时间。
- 必需声明。

如果 Token 无效，认证失败。

#### 4.14.6 第六步：查询当前用户

从 Payload 获取：

- sub
- tenant_id

根据用户 ID 和租户 ID 联合查询。

然后检查：

- 用户存在。
- 用户属于该租户。
- 用户处于启用状态。
- 租户处于启用状态。

通过后返回当前用户对象。

#### 4.14.7 第七步：权限检查

如果接口要求：

```text
ticket:read
```

则调用：

```python
require_permission("ticket:read")
```

查询用户角色及角色权限。

如果权限存在，继续执行业务接口。

否则返回：

```text
403 Forbidden
```

#### 4.14.8 第八步：执行业务操作

通过身份认证和权限授权后，才允许执行工单、订单等业务操作。

但仍然需要对具体业务数据进行租户和数据范围过滤。

例如：

即使用户有 ticket:read，也不能因此读取其他租户的工单。

这意味着：

身份认证、功能权限和数据范围控制是三个不同层面的安全检查。

### 4.15 工程问题与踩坑记录

#### 4.15.1 复合外键创建失败

**问题：**

复合外键引用 users 的 `(tenant_id, id)` 时，PostgreSQL 报错。

**原因：**

目标列组合没有对应的唯一约束。

**解决：**

增加：

```sql
UNIQUE (tenant_id, id)
```

**经验：**

复合外键引用的列组合必须满足数据库对引用目标唯一性的要求。

#### 4.15.2 ORM 表没有被 Alembic 发现

**问题：**

Alembic Metadata 中没有完整的模型表。

**原因：**

模型模块没有被导入，或者模型没有继承统一 Base。

**解决：**

检查模型导入、Base 和 target_metadata。

最终确认六张表均注册到 Base.metadata。

#### 4.15.3 ORM 表名写错

**问题：**

关联表名称与数据库真实表名不一致。

**原因：**

role_permissions 曾经误写为 singular。

**解决：**

统一使用正确表名：

```text
role_permissions
```

**经验：**

数据库表名、ORM **tablename**、relationship secondary 必须一致。

#### 4.15.4 Session 事务重复开启

**问题：**

出现事务已经开启的异常。

**原因：**

SQLAlchemy autobegin 已经自动开启事务，代码又调用 session.begin()。

**解决：**

明确事务所有权，避免重复开启事务。

#### 4.15.5 OAuth2PasswordBearer 与 JSON 登录不匹配

**问题：**

Swagger 页面显示 OAuth2 Password Flow 的用户名和密码输入框，但项目登录接口采用 JSON 请求。

**原因：**

OAuth2PasswordBearer 的 tokenUrl 是 OAuth2 文档和 Token 提取机制的一部分，并不代表项目已经实现了与 Swagger 表单完全匹配的 OAuth2 Password Flow。

**解决：**

本项目保留 OAuth2PasswordBearer 用于提取 Bearer Token，通过 curl 验证 JSON 登录接口。

**经验：**

Token 提取方式与登录请求格式是不同的问题。

#### 4.15.6 测试数据库连接错误

**问题：**

出现 localhost、IPv6 或数据库连接失败。

**原因：**

当时 PostgreSQL Docker 容器未启动。

**解决：**

先检查 Docker 容器状态，再检查连接配置。

**经验：**

数据库连接问题不一定是 URL 错误，也可能是底层服务未运行。

#### 4.15.7 测试异步 Fixture 报错

**问题：**

pytest 提示 async fixture 没有对应的插件或 Hook 处理。

**原因：**

异步 Fixture 配置与 pytest-asyncio 不匹配。

**解决：**

统一 pytest-asyncio 配置和异步 Fixture 声明。

#### 4.15.8 测试事件循环冲突

**问题：**

异步测试中出现事件循环相关异常。

**原因：**

连接池连接的生命周期与测试事件循环生命周期不匹配。

**解决：**

测试数据库引擎使用 NullPool，并统一事件循环作用域。

#### 4.15.9 Fixture 返回值类型不一致

**问题：**

出现：

```text
UUID object is not subscriptable
```

**原因：**

Fixture 只返回 UUID，但测试代码使用：

```python
test_tenant["code"]
```

**解决：**

统一 Fixture 返回字典，包含 id、code 和其他测试需要的字段。

#### 4.15.10 测试数据清理违反外键约束

**问题：**

删除用户或租户时出现外键约束错误。

**原因：**

仍然存在关联记录。

**解决：**

按照依赖关系先删除关联表记录，再删除用户，最后删除租户。

### 4.16 技术选型与架构取舍

#### 4.16.1 为什么使用共享数据库多租户？

优点：

- 基础设施成本较低。
- 数据库维护统一。
- 方便统一部署。
- 适合当前项目规模。

缺点：

- 所有业务查询都必须正确处理 tenant_id。
- 一旦租户过滤遗漏，可能发生数据泄露。
- 大租户和小租户之间可能存在资源竞争。

未来如果业务规模扩大，可以考虑 Schema-per-Tenant 或 Database-per-Tenant。

#### 4.16.2 为什么使用 RBAC？

RBAC 将用户、角色和权限分开。

优势：

- 权限可以独立管理。
- 角色可以动态配置。
- 不需要在业务代码中硬编码角色。
- 适合企业组织管理。

不足：

传统 RBAC 不能完全表达复杂的数据访问规则。

例如：

客服只能查看自己负责的工单。

后续需要结合业务数据范围控制。

#### 4.16.3 为什么使用 JWT？

优点：

- 请求中可以携带身份声明。
- 便于前后端分离。
- 服务端可以验证 Token 签名。
- 不必仅依靠服务端 Session 保存身份。

缺点：

- Token 发出后默认不会自动失效。
- Token 泄露后，在有效期内可能被重放。
- 需要设计撤销和刷新机制。

本项目目前通过数据库状态检查来支持用户和租户停用。

#### 4.16.4 为什么使用 SQLAlchemy 2.x？

优点：

- Python ORM。
- 支持异步数据库访问。
- 支持复杂关系映射。
- 支持事务管理。
- 与 Alembic 配合成熟。

需要注意：

异步 ORM 不意味着可以忽略事务和 Session 生命周期。

#### 4.16.5 为什么使用 pytest？

pytest 适合建立自动化测试体系。

本项目通过 Fixtures 实现：

- 测试数据准备。
- 测试数据库隔离。
- 测试 Token 创建。
- 测试数据清理。

后续可以进一步增加集成测试、权限边界测试和端到端测试。

### 4.17 生产环境仍需完善的能力

本节完成了基础认证授权系统，但距离完整生产级 IAM 仍有一些能力需要后续建设。

| 能力             | 当前情况           |
| ---------------- | ------------------ |
| 用户注册         | 已实现             |
| 用户登录         | 已实现             |
| Argon2 密码哈希  | 已实现             |
| JWT Access Token | 已实现             |
| 当前用户认证     | 已实现             |
| RBAC             | 已实现基础版本     |
| 多租户身份校验   | 已实现             |
| 用户停用         | 已实现认证检查     |
| 租户停用         | 已实现认证检查     |
| Refresh Token    | 尚未实现完整机制   |
| Token 黑名单     | 尚未实现           |
| 登录限流         | 尚未实现           |
| 密码重置         | 尚未实现           |
| 登录审计日志     | 尚未完整实现       |
| 细粒度数据权限   | 后续工单业务中实现 |
| 组织与部门权限   | 尚未实现           |
| 多因素认证 MFA   | 尚未实现           |

这些能力不应因为当前 18 项测试通过，就被误认为已经完成。

生产环境还需要结合实际威胁模型、合规要求和部署架构继续完善。

### 4.18 面试重点总结

#### 4.18.1 什么是多租户？

多个企业共享同一套应用系统，但每个企业的数据需要相互隔离。

本项目使用共享数据库，通过 tenant_id 区分租户数据。

#### 4.18.2 为什么要使用复合外键？

防止关联数据跨租户。

例如 user_roles 不仅需要保证 user_id 和 role_id 存在，还需要保证二者属于同一个租户。

#### 4.18.3 ORM 和数据库外键有什么区别？

ORM relationship 负责 Python 对象之间的关联。

数据库外键负责数据库层面的引用完整性。

两者职责不同。

#### 4.18.4 flush 和 commit 有什么区别？

flush 将 Session 中待处理变更发送到数据库。

commit 提交事务，使事务中的变更正式生效。

#### 4.18.5 SQLAlchemy autobegin 是什么？

Session 在执行数据库操作时可能自动开始事务。

如果事务已经开始，再次无条件调用 begin()，就可能发生事务已开启错误。

#### 4.18.6 Alembic 为什么需要 target_metadata？

Alembic 需要读取 ORM Metadata，了解项目定义的数据库表结构，才能进行结构差异检测和迁移生成。

#### 4.18.7 JWT 是如何工作的？

服务端将用户身份声明放入 Payload，使用密钥签名。

客户端携带 Token。

服务端通过验证签名、有效期和必要声明确认 Token 的可信性。

#### 4.18.8 JWT 为什么不是加密？

JWT Payload 默认是 Base64URL 编码，不是加密。

签名用于保证完整性，不负责隐藏内容。

#### 4.18.9 为什么有效 Token 仍然可能返回 401？

因为 Token 有效不代表用户当前仍然有效。

数据库中的用户可能被删除、停用，或者租户关系不匹配。

#### 4.18.10 Authentication 和 Authorization 有什么区别？

Authentication 确认用户身份。

Authorization 判断用户是否拥有执行操作的权限。

#### 4.18.11 RBAC 是什么？

通过用户、角色和权限之间的关联实现授权管理。

用户通过角色获得权限，业务接口检查权限编码。

#### 4.18.12 为什么 RBAC 不能完全解决数据权限？

RBAC 解决能不能执行某类操作。

但不一定能解决可以访问哪些具体数据。

还需要数据范围过滤。

#### 4.18.13 为什么要有测试数据库？

防止自动化测试污染开发数据，并保证测试可以独立、重复执行。

#### 4.18.14 为什么异步测试需要关注事件循环？

异步数据库连接可能与事件循环生命周期关联。

如果连接池复用的连接跨越不兼容的事件循环，就可能出现异常。

## 5. 售后工单业务系统

### 5.1 售后工单业务需求与领域模型

#### 5.1.1 本节概述与系统设计

售后工单业务系统是整个企业售后 Agent 项目的业务基础。

前面已经完成了用户、租户、角色、权限和认证系统。本节在这些基础设施之上，建立真正的售后业务模型，使系统具备创建工单、查询工单、更新工单、分配处理人、流转工单状态等能力。

本节有一个重要的设计原则：

**Agent 不应该直接操作数据库，而应该通过业务 Service 使用已经定义好的业务能力。**

例如，未来用户向 Agent 发送：

- 帮我创建一个售后工单。
- 查询我上周提交的工单。
- 把工单分配给某位客服。
- 将工单状态改成处理中。
- 查询目前还有哪些工单没有解决。

Agent 最终需要调用工单业务能力完成这些操作。

因此，本节需要构建一个相对独立的工单业务系统，为后续 Agent Tools 提供可靠的业务接口。

本节主要完成以下内容：

1. 工单业务需求分析与领域模型设计。
2. 工单数据库模型与数据库迁移。
3. 工单请求、响应 Schema。
4. 工单 Service 业务层。
5. 工单 API 与路由。
6. 工单状态流转规则。
7. 工单权限控制与多租户数据隔离。
8. 数据库、Service、API 自动化测试。

本节暂时不涉及 LangGraph、Agent Tools、RAG、MCP、人工审批和 Agent 实时事件推送。这些能力会在后续章节逐步接入。

#### 5.1.2 什么是工单（Ticket）？

工单是企业服务系统中用于记录、跟踪和处理客户问题的业务对象。

一个工单通常包含：

| 字段        | 说明                   |
| ----------- | ---------------------- |
| id          | 工单唯一标识           |
| tenant_id   | 所属租户               |
| customer_id | 提交工单的客户         |
| assignee_id | 当前负责处理工单的员工 |
| title       | 工单标题               |
| description | 问题详细描述           |
| status      | 工单当前状态           |
| priority    | 工单优先级             |
| created_at  | 创建时间               |
| updated_at  | 最后更新时间           |

例如：

```json
{
  "id": "工单UUID",
  "title": "设备无法启动",
  "description": "设备接通电源后没有任何反应",
  "status": "open",
  "priority": "high"
}
```

这条记录代表客户提交了一个设备无法启动的问题，目前尚未进入处理状态，优先级为高。

工单不是一条普通文本记录，而是具有生命周期、业务规则、权限边界和处理流程的业务实体。

#### 5.1.3 工单系统需要解决什么问题？

企业售后系统不能只实现简单的数据库增删改查。

至少需要解决以下问题：

**第一，工单归属问题。**

每个工单都必须属于一个租户，并且必须知道由哪个客户提交。

**第二，处理人问题。**

工单可以暂时没有处理人，也可以在后续分配给某位客服。

**第三，状态流转问题。**

工单不能随意在不同状态之间跳转，需要按照业务规则进行流转。

**第四，数据访问范围问题。**

客户只能查看自己的工单，客服可以查看当前租户内的工单，但不能访问其他租户的数据。

**第五，业务操作权限问题。**

客户可以创建工单，但不能随意修改、删除或者分配工单。

**第六，数据完整性问题。**

即使业务代码存在遗漏，数据库也应该通过外键、唯一约束和 CHECK 约束阻止部分非法数据写入。

这些问题决定了工单系统必须同时具备数据库约束、Service 业务规则和 API 权限控制，而不能仅仅依靠前端隐藏按钮。

#### 5.1.4 工单领域模型

本项目使用 Ticket 作为核心工单实体。

主要关系如下：

```text
Tenant
  |
  | 1:N
  |
  +------------------ Ticket
                         |
                         | N:1
                         |
                       User
                       客户

Ticket
  |
  | N:1
  |
User
处理人（可为空）
```

一个租户可以拥有多个工单。

一个客户可以提交多个工单。

一个员工可以负责处理多个工单。

一个工单只能属于一个租户，只能有一个客户提交，可以暂时没有处理人。

需要注意，客户和处理人虽然都是 User，但在业务上承担不同职责：

- customer_id：表示工单的提交者。
- assignee_id：表示工单的处理者。

二者不能混淆。

#### 5.1.5 为什么工单需要 tenant_id？

项目采用多租户架构。

不同企业可以同时使用同一个售后系统，但企业之间的数据必须相互隔离。

例如：

```text
租户 A
  用户 A1
  用户 A2
  工单 A1
  工单 A2

租户 B
  用户 B1
  用户 B2
  工单 B1
  工单 B2
```

如果查询工单时只根据 ticket_id 查询：

```python
select(Ticket).where(Ticket.id == ticket_id)
```

就没有明确体现当前用户的租户边界。

正确的查询必须同时约束工单 ID 和租户 ID：

```python
select(Ticket).where(
    Ticket.id == ticket_id,
    Ticket.tenant_id == tenant_id,
)
```

这样即使调用者知道其他租户的工单 UUID，也无法通过正常业务查询获取其他租户的数据。

**设计原则：租户隔离必须由后端强制执行，不能依赖前端传入的 tenant_id。**

#### 5.1.6 本节整体分层架构

本节采用分层架构：

```text
客户端
  |
  v
FastAPI Router
  |
  | 参数校验、身份认证、权限检查
  v
Ticket Service
  |
  | 业务规则、数据范围、状态流转
  v
SQLAlchemy ORM
  |
  v
PostgreSQL
```

每一层承担不同职责：

| 层         | 主要职责                           |
| ---------- | ---------------------------------- |
| API Router | 接收 HTTP 请求、校验参数、处理响应 |
| Schema     | 定义输入输出数据结构               |
| Service    | 执行业务规则和业务操作             |
| ORM Model  | 描述数据库表结构和关系             |
| PostgreSQL | 持久化数据并执行数据库约束         |

分层的意义在于：

- API 不直接编写复杂业务逻辑。
- Service 不依赖 HTTP 请求对象。
- Schema 不负责数据库操作。
- ORM Model 不负责处理用户权限。
- 数据库约束负责兜底部分数据完整性问题。

后续 Agent Tools 可以直接调用 Service，而不需要模拟 HTTP 请求。

### 5.2 工单数据库模型设计

#### 5.2.1 为什么先设计数据库？

工单是一个需要长期保存的业务对象。

工单创建后，需要在不同请求之间保持数据一致；工单状态发生变化，需要能够追溯当前状态；工单分配处理人后，需要能够确定责任归属。

因此，首先需要定义数据库结构。

本项目使用 PostgreSQL 作为关系型数据库，使用 SQLAlchemy 2.x 定义 ORM 模型，通过 Alembic 管理数据库迁移。

数据库设计不仅要满足当前需求，还要考虑后续 Agent、RAG、审批和执行轨迹系统的扩展。

#### 5.2.2 Ticket 表结构

本项目的 Ticket 表包含以下字段：

| 字段        | 数据类型                 | 约束           | 说明       |
| ----------- | ------------------------ | -------------- | ---------- |
| id          | UUID                     | 主键           | 工单 ID    |
| tenant_id   | UUID                     | 外键、非空     | 所属租户   |
| customer_id | UUID                     | 复合外键、非空 | 提交客户   |
| assignee_id | UUID                     | 复合外键、可空 | 处理员工   |
| title       | VARCHAR(200)             | 非空           | 工单标题   |
| description | VARCHAR(5000)            | 非空           | 工单描述   |
| status      | VARCHAR(30)              | 非空、CHECK    | 工单状态   |
| priority    | VARCHAR(20)              | 非空、CHECK    | 工单优先级 |
| created_at  | TIMESTAMP WITH TIME ZONE | 非空           | 创建时间   |
| updated_at  | TIMESTAMP WITH TIME ZONE | 非空           | 更新时间   |

#### 5.2.3 为什么主键继续使用 UUID？

本项目的 Tenant、User、Role、Permission 等模型已经采用 UUID，因此 Ticket 继续使用 UUID。

UUID 与数据库自增整数各有适用场景。

| 对比项         | 自增整数         | UUID           |
| -------------- | ---------------- | -------------- |
| 数据长度       | 较小             | 较大           |
| 索引空间       | 相对较小         | 相对较大       |
| 可预测性       | 较强             | 较弱           |
| 多服务生成 ID  | 需要协调         | 可以独立生成   |
| 分布式数据合并 | 需要处理 ID 冲突 | 更容易避免冲突 |
| URL 暴露       | 容易推测数量     | 不容易推测顺序 |

自增整数并不是错误设计。

如果是单体业务系统，数据规模和分布式需求有限，自增整数完全可以使用。

但本项目是面向企业级 Agent 的多租户系统，后续可能存在多个服务、异步任务和独立业务模块，因此继续使用 UUID 可以保持主键策略一致，并降低跨系统合并数据时的 ID 冲突风险。

需要注意：

UUID 并不是权限控制机制。即使使用 UUID，仍然必须验证用户身份、租户归属和业务权限。

#### 5.2.4 为什么使用复合外键？

工单表中存在两个用户关联：

- customer_id：工单提交人。
- assignee_id：工单处理人。

如果只建立普通外键：

```text
tickets.customer_id -> users.id
```

只能保证关联的用户存在，却不能保证用户和工单属于同一个租户。

例如：

```text
工单属于租户 A
客户属于租户 B
```

普通外键仍可能允许这种关联。

这会破坏多租户数据完整性。

因此，本项目使用复合外键：

```text
(tickets.tenant_id, tickets.customer_id)
    ->
(users.tenant_id, users.id)
```

处理人也使用相同的设计：

```text
(tickets.tenant_id, tickets.assignee_id)
    ->
(users.tenant_id, users.id)
```

这样数据库可以保证工单与关联用户属于同一个租户。

要建立这样的复合外键，被引用表必须具有匹配的唯一约束或主键约束。因此，User 模型中需要存在：

```python
UniqueConstraint(
    "tenant_id",
    "id",
    name="uq_users_tenant_id_id",
)
```

虽然 id 已经是主键，但数据库仍需要与复合外键匹配的唯一约束。

#### 5.2.5 为什么 assignee_id 可以为空？

工单创建时，不一定已经确定由谁处理。

例如：

```text
客户提交工单
    |
    v
工单进入待处理队列
    |
    v
主管分配客服
    |
    v
客服开始处理
```

如果 assignee_id 强制非空，那么创建工单时就必须指定处理人。

这会限制实际业务流程。

因此：

```python
assignee_id = mapped_column(
    UUID(as_uuid=True),
    nullable=True,
)
```

允许工单在未分配状态下存在。

但允许为空不代表可以随意填写。

一旦指定处理人，数据库仍然需要保证该用户属于当前租户。

#### 5.2.6 为什么使用 CHECK 约束？

工单状态和优先级都有明确的可选范围。

状态：

```text
open
in_progress
resolved
closed
```

优先级：

```text
low
medium
high
urgent
```

如果没有数据库约束，错误数据可能被写入：

```text
status = "processing"
priority = "super"
```

这种数据可能导致后续业务判断失效。

因此，在数据库层增加 CHECK 约束。

状态约束：

```sql
CHECK (
    status IN (
        'open',
        'in_progress',
        'resolved',
        'closed'
    )
)
```

优先级约束：

```sql
CHECK (
    priority IN (
        'low',
        'medium',
        'high',
        'urgent'
    )
)
```

数据库 CHECK 约束负责限制字段取值范围。

但它不能完整表达状态流转规则。

例如，数据库可以保证状态只能是 open、in_progress、resolved、closed，却不能仅凭这个约束判断 open 是否允许直接变成 closed。

状态流转规则需要由 Service 层控制。

#### 5.2.7 为什么 created_at 和 updated_at 使用时区感知时间？

企业业务系统通常涉及不同地区的用户。

如果时间没有明确时区，可能出现：

- 数据库存储的是 UTC。
- 后端按本地时间理解。
- 前端又按浏览器时区转换。
- 最终显示时间不一致。

因此，本项目使用 PostgreSQL 的带时区时间类型，并在 Python 中使用 timezone-aware datetime。

核心原则：

**系统内部统一使用明确时区的时间，展示时再根据用户所在地区转换。**

created_at 表示记录创建时间。

updated_at 表示记录最后更新时间。

更新工单时，应同步更新 updated_at。

#### 5.2.8 SQLAlchemy ORM 模型

文件：

```text
backend/app/models/ticket.py
```

模型结构如下：

```python
import uuid
from datetime import UTC, datetime

from sqlalchemy import (
    CheckConstraint,
    ForeignKey,
    ForeignKeyConstraint,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Ticket(Base):
    __tablename__ = "tickets"

    __table_args__ = (
        ForeignKeyConstraint(
            ["tenant_id", "customer_id"],
            ["users.tenant_id", "users.id"],
            name="fk_tickets_customer_tenant",
        ),
        ForeignKeyConstraint(
            ["tenant_id", "assignee_id"],
            ["users.tenant_id", "users.id"],
            name="fk_tickets_assignee_tenant",
        ),
        CheckConstraint(
            "status IN ('open', 'in_progress', 'resolved', 'closed')",
            name="ck_tickets_status",
        ),
        CheckConstraint(
            "priority IN ('low', 'medium', 'high', 'urgent')",
            name="ck_tickets_priority",
        ),
        UniqueConstraint(
            "tenant_id",
            "id",
            name="uq_tickets_tenant_id_id",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        comment="工单唯一标识",
    )

    tenant_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("tenants.id"),
        nullable=False,
        index=True,
        comment="所属租户 ID",
    )

    customer_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        nullable=False,
        comment="提交工单的客户 ID",
    )

    assignee_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        nullable=True,
        comment="负责处理工单的员工 ID",
    )

    title: Mapped[str] = mapped_column(
        String(200),
        nullable=False,
        comment="工单标题",
    )

    description: Mapped[str] = mapped_column(
        String(5000),
        nullable=False,
        comment="工单详细描述",
    )

    status: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        default="open",
        server_default=text("'open'"),
        comment="工单状态",
    )

    priority: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="medium",
        server_default=text("'medium'"),
        comment="工单优先级",
    )

    created_at: Mapped[datetime] = mapped_column(
        default=lambda: datetime.now(UTC),
        nullable=False,
        comment="创建时间",
    )

    updated_at: Mapped[datetime] = mapped_column(
        default=lambda: datetime.now(UTC),
        onupdate=lambda: datetime.now(UTC),
        nullable=False,
        comment="最后更新时间",
    )
```

说明：上面展示的是模型设计中的关键字段和约束。实际项目文件以已经完成并通过测试的版本为准，不要为了让代码与笔记逐字一致而覆盖现有文件。

#### 5.2.9 default 与 server_default 的区别

SQLAlchemy 中有两个容易混淆的概念。

`default`：

由 SQLAlchemy 在构造 INSERT 操作时提供默认值。

`server_default`：

由数据库服务器在 INSERT 时提供默认值。

例如：

```python
default="open"
```

表示通过 SQLAlchemy 执行插入时，如果没有提供 status，SQLAlchemy 可以使用 open。

```python
server_default=text("'open'")
```

表示数据库本身也有默认值。

两者可以同时使用。

对于企业业务系统，数据库默认值能够在其他程序直接执行 SQL 写入时继续发挥作用。

因此，本项目为 status 和 priority 同时设置 Python 端默认值和数据库端默认值。

#### 5.2.10 为什么使用 Alembic 管理数据库结构？

ORM 模型定义的是 Python 代码中的数据结构。

数据库中真正存在的表结构需要通过迁移同步。

如果直接修改数据库表结构，代码和数据库可能逐渐不一致。

Alembic 通过迁移文件记录数据库结构变化。

例如：

```text
003bc1157e68
      |
      v
4375fbe4c10a
```

当前项目中：

- `003bc1157e68`：用户、认证与权限系统的迁移版本。
- `4375fbe4c10a`：新增工单表的迁移版本。

执行迁移：

```bash
alembic upgrade head
```

查看当前版本：

```bash
alembic current
```

检查 ORM 模型与迁移是否存在未生成的差异：

```bash
alembic check
```

`alembic check` 成功并显示：

```text
No new upgrade operations detected.
```

说明当前模型元数据与数据库迁移状态没有发现需要新增的迁移操作。

需要注意，Alembic 迁移文件本身也是项目代码的一部分，必须纳入版本管理。

#### 5.2.11 本节数据库实践验收

已经完成：

- Ticket ORM 模型。
- 工单表与用户、租户之间的关联。
- 客户与处理人的复合外键。
- 状态和优先级 CHECK 约束。
- 字段注释和表注释。
- Alembic 工单迁移。
- 开发数据库迁移。
- 测试数据库迁移。
- ORM Mapper 配置检查。

当前迁移版本：

```text
4375fbe4c10a (head)
```

数据库模型注册后，Base.metadata 包含 7 张表。

数据库层测试已覆盖：

1. 不指定处理人也可以创建工单。
2. 不能将其他租户的客户关联到工单。
3. 不能将其他租户的员工关联到工单。
4. 不允许非法工单状态。
5. 不允许非法优先级。

### 5.3 工单 Schema 与数据校验

#### 5.3.1 为什么需要 Schema？

数据库模型描述的是数据如何存储。

API Schema 描述的是客户端可以提交什么数据，以及服务端向客户端返回什么数据。

二者解决的问题不同。

例如，Ticket 数据库模型中包含：

```text
id
tenant_id
customer_id
assignee_id
title
description
status
priority
created_at
updated_at
```

但创建工单时，客户不应该自己指定：

- 工单 ID。
- 所属租户 ID。
- 客户 ID。
- 工单创建时间。
- 工单当前状态。

这些字段应该由后端根据当前登录用户和业务规则生成。

因此，不能直接将 ORM 模型当成 API 输入模型使用。

#### 5.3.2 创建 Schema：TicketCreate

文件：

```text
backend/app/schemas/ticket.py
```

创建请求：

```python
import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class TicketCreate(BaseModel):
    title: str = Field(
        min_length=1,
        max_length=200,
        description="工单标题",
    )

    description: str = Field(
        min_length=1,
        max_length=5000,
        description="工单详细描述",
    )

    priority: Literal[
        "low",
        "medium",
        "high",
        "urgent",
    ] = Field(
        default="medium",
        description="工单优先级",
    )
```

这里有三个重要设计。

**第一，限制字符串长度。**

title 最大 200 个字符，description 最大 5000 个字符。

这样可以避免客户端提交明显超出业务范围的数据。

**第二，使用 Literal 限制优先级。**

priority 只能是：

```text
low
medium
high
urgent
```

如果客户端提交：

```json
{
  "priority": "super"
}
```

Pydantic 会在进入 Service 之前拒绝请求。

**第三，客户端不能指定租户和客户。**

租户和客户身份从认证后的 current_user 获取。

这样可以避免客户端通过修改请求参数伪造身份归属。

#### 5.3.3 更新 Schema：TicketUpdate

更新工单与创建工单不同。

创建时，标题和描述是必需字段。

更新时，客户端可能只修改标题，也可能只修改描述。

因此，更新字段允许为空：

```python
class TicketUpdate(BaseModel):
    title: str | None = Field(
        default=None,
        min_length=1,
        max_length=200,
    )

    description: str | None = Field(
        default=None,
        min_length=1,
        max_length=5000,
    )

    priority: Literal[
        "low",
        "medium",
        "high",
        "urgent",
    ] | None = None
```

例如：

只修改标题：

```json
{
  "title": "设备无法启动，需要尽快处理"
}
```

只修改优先级：

```json
{
  "priority": "urgent"
}
```

这里需要区分三个概念：

- 字段没有出现在请求中。
- 字段出现，但值为 null。
- 字段出现，并且有实际值。

在 PATCH 请求中，这三种情况可能具有不同含义。

本项目 Service 使用：

```python
model_dump(
    exclude_unset=True,
    exclude_none=True,
)
```

其含义是：

- `exclude_unset=True`：排除客户端没有提交的字段。
- `exclude_none=True`：排除值为 None 的字段。

这样可以避免客户端没有提交某个字段时，将数据库原值意外覆盖。

#### 5.3.4 响应 Schema：TicketResponse

服务端返回的数据结构：

```python
class TicketResponse(BaseModel):
    id: uuid.UUID
    customer_id: uuid.UUID
    assignee_id: uuid.UUID | None

    title: str
    description: str
    status: str
    priority: str

    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(
        from_attributes=True,
    )
```

这里最重要的是：

```python
model_config = ConfigDict(
    from_attributes=True,
)
```

SQLAlchemy 查询返回的是 ORM 对象，而不是普通字典。

Pydantic 默认需要明确的数据来源和验证方式。

`from_attributes=True` 允许 Pydantic 从 ORM 对象属性中读取数据，生成响应模型。

例如：

```python
ticket = await db.get(Ticket, ticket_id)

response = TicketResponse.model_validate(ticket)
```

Pydantic 可以从 ticket 对象中读取 id、title、status 等属性。

注意：`from_attributes=True` 主要用于需要从对象属性读取数据的响应模型，不需要机械地加到所有 Schema 中。

#### 5.3.5 分页响应 Schema：TicketListResponse

工单列表可能包含大量数据，不能每次都返回全部记录。

因此需要分页。

```python
class TicketListResponse(BaseModel):
    items: list[TicketResponse]

    total: int = Field(ge=0)
    page: int = Field(ge=1)
    page_size: int = Field(ge=1)
```

字段说明：

- items：当前页的工单列表。
- total：符合筛选条件的工单总数。
- page：当前页码。
- page_size：每页数量。

例如：

```json
{
  "items": [],
  "total": 126,
  "page": 1,
  "page_size": 20
}
```

这表示符合查询条件的工单共有 126 条，本次返回第一页，每页最多 20 条。

#### 5.3.6 工单分配和状态更新 Schema

分配处理人：

```python
class TicketAssignRequest(BaseModel):
    assignee_id: uuid.UUID
```

修改状态：

```python
class TicketStatusUpdate(BaseModel):
    status: Literal[
        "open",
        "in_progress",
        "resolved",
        "closed",
    ]
```

使用 Literal 可以在 API 输入阶段限制状态的取值范围。

但是，合法状态值不代表合法状态转换。

例如，closed 是合法状态，但不能说明当前 open 工单就可以直接变成 closed。

这部分业务规则仍然需要 Service 层检查。

#### 5.3.7 Schema 与 ORM Model 的职责边界

| 对比              | ORM Model           | Pydantic Schema  |
| ----------------- | ------------------- | ---------------- |
| 主要职责          | 数据库存储结构      | API 输入输出结构 |
| 定义数据库字段    | 是                  | 否               |
| 定义数据库外键    | 是                  | 否               |
| 校验请求数据      | 不负责主要 API 校验 | 是               |
| 控制 API 暴露字段 | 不直接负责          | 是               |
| 负责数据库查询    | 配合 ORM            | 否               |
| 生成 API 文档结构 | 间接                | 是               |

一个常见错误是直接将 ORM 模型用于请求体。

这样会让客户端接触到本来不应该由其控制的字段，甚至造成越权修改。

本项目将数据库模型和 API Schema 分离，避免这种耦合。

#### 5.3.8 本节 Schema 验收

已经完成：

- TicketCreate。
- TicketUpdate。
- TicketResponse。
- TicketListResponse。
- TicketAssignRequest。
- TicketStatusUpdate。

并且明确了：

- 创建请求由后端生成身份和归属信息。
- 更新请求采用部分更新语义。
- 响应模型支持从 ORM 对象读取属性。
- 分页结果使用统一结构。
- 状态字段的取值校验与状态流转规则分离。

### 5.4 工单 Service 业务层

#### 5.4.1 为什么需要 Service 层？

Service 是本项目工单业务逻辑的核心。

API Router 负责接收 HTTP 请求，但业务规则不应该全部写在 Router 中。

例如，创建工单时需要：

1. 确定当前租户。
2. 确定当前客户。
3. 创建工单 ORM 对象。
4. 写入数据库。
5. 提交事务。
6. 刷新对象。
7. 返回业务结果。

如果这些逻辑全部写在 API 中，未来 Agent Tools 想创建工单时，就必须重复实现同样的业务逻辑。

这会导致：

- API 和 Agent Tools 业务行为不一致。
- 业务规则重复。
- 修改逻辑时需要修改多个地方。
- 测试困难。
- 业务能力无法独立复用。

因此，本项目采用：

```text
API Router
    |
    v
Ticket Service
    |
    v
SQLAlchemy
```

未来 Agent Tools 可以直接调用：

```text
Agent Tool
    |
    v
Ticket Service
    |
    v
SQLAlchemy
```

这样 API 和 Agent 共用同一套业务规则。

#### 5.4.2 Service 的主要职责

当前 Ticket Service 包含以下核心方法：

| 方法                  | 业务职责               |
| --------------------- | ---------------------- |
| create_ticket         | 创建工单               |
| get_ticket            | 查询单个工单           |
| list_tickets          | 查询工单列表           |
| update_ticket         | 修改工单信息           |
| assign_ticket         | 分配处理人             |
| delete_ticket         | 删除工单               |
| change_ticket_status  | 修改工单状态           |
| _is_staff_member      | 判断是否为员工         |
| _require_staff_member | 要求当前用户必须是员工 |

Service 需要接收已经确定的身份信息和数据库 Session。

它不应该自己从 HTTP Header 中解析 JWT，也不应该直接读取 FastAPI Request。

身份认证由 API 依赖负责，Service 接收认证后的用户信息。

#### 5.4.3 创建工单：create_ticket

创建工单的核心流程：

```text
API 收到创建请求
    |
    v
认证当前用户
    |
    v
检查 ticket:create 权限
    |
    v
从 current_user 获取 tenant_id 和 customer_id
    |
    v
调用 create_ticket
    |
    v
创建 Ticket ORM 对象
    |
    v
commit
    |
    v
refresh
    |
    v
返回工单
```

核心代码逻辑：

```python
ticket = Ticket(
    tenant_id=tenant_id,
    customer_id=customer_id,
    title=data.title,
    description=data.description,
    priority=data.priority,
)

db.add(ticket)

await db.commit()
await db.refresh(ticket)
```

这里有几个需要理解的地方。

**db.add(ticket)**

将 ORM 对象加入当前 Session，表示后续事务需要处理这个对象。

**db.commit()**

提交当前事务，使数据库持久化本次修改。

**db.refresh(ticket)**

从数据库重新读取对象数据，确保当前 ORM 对象包含数据库生成或更新后的值。

如果数据库生成了默认值，refresh 可以让当前对象获得数据库中的实际值。

本项目在提交失败时进行 rollback，避免失败事务继续影响当前 Session。

#### 5.4.4 查询工单：get_ticket

查询工单时，需要同时考虑：

- 工单是否存在。
- 工单是否属于当前租户。
- 当前用户是否有权查看。
- 如果是客户，工单是否属于当前客户。

员工可以查看当前租户全部工单。

客户只能查看自己的工单。

因此，查询条件不是固定的，需要根据用户角色决定数据范围。

基本租户条件：

```python
select(Ticket).where(
    Ticket.id == ticket_id,
    Ticket.tenant_id == tenant_id,
)
```

如果当前用户是客户，还需要增加：

```python
Ticket.customer_id == requester_id
```

最终效果：

```text
客户 A 查询工单
    |
    +-- 工单属于租户 A
    |
    +-- 工单 customer_id 必须是客户 A
```

即使客户 A 知道客户 B 的工单 UUID，也不能读取客户 B 的工单。

这属于对象级数据访问控制。

#### 5.4.5 查询工单列表：list_tickets

工单列表通常需要支持：

- 按租户查询。
- 按角色限制数据范围。
- 按状态筛选。
- 按优先级筛选。
- 分页。
- 返回总数。

首先构建基础查询：

```python
query = select(Ticket).where(
    Ticket.tenant_id == tenant_id
)
```

客户只能查看自己的工单：

```python
if not is_staff:
    query = query.where(
        Ticket.customer_id == requester_id
    )
```

状态筛选：

```python
if status:
    query = query.where(
        Ticket.status == status
    )
```

优先级筛选：

```python
if priority:
    query = query.where(
        Ticket.priority == priority
    )
```

分页：

```python
offset = (page - 1) * page_size

query = query.offset(offset).limit(page_size)
```

总数查询需要使用符合相同筛选条件的统计查询，不能直接将当前页数量当作总数。

排序方面，本项目使用：

```python
.order_by(
    Ticket.created_at.desc(),
    Ticket.id.desc(),
)
```

这里使用两个排序字段。

只根据 created_at 排序时，多个工单可能具有完全相同的创建时间，分页边界可能不稳定。

增加 id 作为第二排序条件，可以提供更稳定的排序结果。

这对于分页查询尤其重要。

#### 5.4.6 修改工单：update_ticket

修改工单时，本项目规定只有员工可以执行更新操作。

核心流程：

```text
检查员工身份
    |
    v
根据工单 ID 和 tenant_id 查询
    |
    v
检查工单是否存在
    |
    v
提取客户端实际提交的字段
    |
    v
更新 ORM 对象
    |
    v
commit
    |
    v
refresh
```

使用：

```python
update_data = data.model_dump(
    exclude_unset=True,
    exclude_none=True,
)
```

提取真正提交的字段。

如果请求体为空，或者没有任何有效更新字段，Service 会拒绝空更新。

这样可以避免无意义的数据库写入。

#### 5.4.7 分配处理人：assign_ticket

分配处理人不是简单修改 assignee_id。

系统必须确认目标用户符合业务要求。

本项目要求目标用户：

1. 必须存在。
2. 必须属于当前租户。
3. 必须处于 active 状态。
4. 必须拥有 agent、supervisor 或 admin 角色。

不能将工单分配给：

- 其他租户的员工。
- 已停用用户。
- 普通客户。

角色判断使用 Role.code，而不是 Role.name。

这是因为：

- name 是展示名称，可能随业务变化。
- code 是稳定的程序标识，用于业务逻辑判断。

例如：

```text
name = 客服
code = agent
```

程序判断角色时应该使用：

```python
role.code
```

而不是：

```python
role.name
```

这样即使将显示名称从“客服”改为“售后专员”，也不会影响业务逻辑。

#### 5.4.8 删除工单：delete_ticket

删除工单同样属于员工操作。

执行前必须：

1. 检查当前用户是否为员工。
2. 根据工单 ID 和租户 ID 查询工单。
3. 确认工单存在。
4. 执行删除。
5. 提交事务。

本项目当前实现的是实际数据库删除。

需要注意，生产环境的工单数据通常涉及审计、客户纠纷和业务追溯，正式上线前应评估软删除、操作日志和数据保留策略。

软删除通常通过增加 deleted_at 或 is_deleted 字段实现，不直接删除业务记录。

本项目当前范围先完成基础删除能力，不提前扩展完整审计体系。

#### 5.4.9 工单状态更新：change_ticket_status

状态更新需要由 Service 控制。

本项目定义的状态流转：

```text
open
  |
  v
in_progress
  |
  v
resolved
  |
  v
closed
```

不允许随意跳转。

Service 使用状态转换表：

```python
ALLOWED_STATUS_TRANSITIONS = {
    "open": {"in_progress"},
    "in_progress": {"resolved"},
    "resolved": {"closed"},
    "closed": set(),
}
```

判断逻辑：

```python
allowed = ALLOWED_STATUS_TRANSITIONS.get(
    ticket.status,
    set(),
)

if new_status not in allowed:
    raise ValueError("不允许的工单状态流转")
```

例如：

| 当前状态    | 目标状态    | 是否允许 |
| ----------- | ----------- | -------- |
| open        | in_progress | 是       |
| open        | resolved    | 否       |
| open        | closed      | 否       |
| in_progress | resolved    | 是       |
| in_progress | closed      | 否       |
| resolved    | closed      | 是       |
| closed      | open        | 否       |

这种设计将状态流转规则集中在 Service 中。

未来增加状态时，可以统一调整状态转换表，而不需要在多个 API 中重复编写判断。

#### 5.4.10 为什么状态规则不直接放在 API？

如果把状态判断放在 API：

```python
@router.patch("/{ticket_id}/status")
async def update_status(...):
    # 在这里判断状态是否合法
```

那么未来 Agent Tools 直接调用 Service 时，就可能绕过 API 中的规则。

结果是：

- API 调用遵守状态规则。
- Agent Tools 调用不遵守状态规则。

这显然不合理。

因此：

**所有影响业务正确性的规则，都应该在 Service 层集中执行。**

API 负责身份认证和入口权限，Service 负责业务操作本身是否合法。

#### 5.4.11 Service 中的员工身份判断

本项目将员工角色定义为：

```python
[
    "agent",
    "supervisor",
    "admin",
]
```

通过当前用户的角色关联判断是否属于员工。

`_is_staff_member` 用于判断员工身份。

`_require_staff_member` 用于要求调用者必须具备员工身份，不符合时抛出业务异常。

这里要区分两个概念：

- 是否属于员工角色。
- 是否拥有某个具体操作权限。

员工身份是业务角色分类，权限是具体操作能力。

例如，未来可能出现某个员工可以查看工单，但不允许删除工单。

因此，不能将“是员工”简单等同于“拥有所有权限”。

本项目在 API 层继续通过 RBAC 权限系统检查具体操作权限，在 Service 层检查业务角色和数据范围。

#### 5.4.12 为什么 Service 不直接处理 HTTPException？

Service 不应该与 FastAPI 的 HTTP 协议强绑定。

例如：

```python
raise HTTPException(status_code=403)
```

这会让 Service 依赖 FastAPI。

未来 Agent Tools 调用 Service 时，并不存在 HTTP 请求，也不应该因为业务操作失败而直接产生 HTTP 异常。

因此，本项目 Service 使用业务异常，例如 ValueError 表达业务失败。

API 层负责将业务异常转换为 HTTP 响应。

这样可以让 Service 独立于具体通信协议。

#### 5.4.13 事务与异常处理

数据库操作涉及事务。

如果一次操作执行失败，需要回滚：

```python
try:
    # 数据库操作
    await db.commit()
except Exception:
    await db.rollback()
    raise
```

rollback 的意义是撤销当前未成功提交的事务。

需要注意：

- commit 成功，事务持久化。
- commit 失败，需要处理异常。
- rollback 后，不应该继续假设之前的修改已经保存。
- 事务边界应围绕一次完整业务操作设计。

本项目 Service 对创建、更新、分配、删除和状态更新等写操作进行事务处理。

#### 5.4.14 本节 Service 验收

已经完成以下业务方法：

- create_ticket
- get_ticket
- list_tickets
- update_ticket
- assign_ticket
- delete_ticket
- change_ticket_status
- _is_staff_member
- _require_staff_member

并且完成了：

- 租户过滤。
- 客户数据范围限制。
- 员工角色判断。
- 处理人资格验证。
- 空 PATCH 拒绝。
- 状态流转检查。
- 分页和筛选。
- 事务提交与回滚。

### 5.5 工单 API 与路由设计

#### 5.5.1 为什么需要 API 层？

Service 提供业务能力，但外部客户端需要通过 HTTP 与后端通信。

因此需要使用 FastAPI Router 将业务能力暴露为 HTTP API。

本项目的工单 API 位于：

```text
backend/app/api/v1/tickets.py
```

统一 API 前缀：

```text
/api/v1
```

工单路由前缀：

```text
/tickets
```

最终完整路径：

```text
/api/v1/tickets
```

#### 5.5.2 工单 API 设计

本项目提供以下接口：

| HTTP 方法 | 路径                          | 功能         | 权限          |
| --------- | ----------------------------- | ------------ | ------------- |
| POST      | /tickets                      | 创建工单     | ticket:create |
| GET       | /tickets                      | 工单列表     | ticket:read   |
| GET       | /tickets/{ticket_id}          | 工单详情     | ticket:read   |
| PATCH     | /tickets/{ticket_id}          | 修改工单     | ticket:update |
| PATCH     | /tickets/{ticket_id}/assignee | 分配处理人   | ticket:update |
| PATCH     | /tickets/{ticket_id}/status   | 修改工单状态 | ticket:update |
| DELETE    | /tickets/{ticket_id}          | 删除工单     | ticket:delete |

每个接口对应明确的业务操作。

#### 5.5.3 创建工单接口

请求：

```http
POST /api/v1/tickets
```

请求体：

```json
{
  "title": "设备无法启动",
  "description": "设备接通电源后没有任何反应",
  "priority": "high"
}
```

接口要求：

```text
ticket:create
```

创建时，tenant_id 和 customer_id 从 current_user 获取。

不能信任客户端传入的 tenant_id 或 customer_id。

原因是客户端提交的身份归属数据属于不可信输入。

认证系统已经通过 JWT 识别了当前用户，后端应当使用认证结果确定数据归属。

#### 5.5.4 工单列表接口

请求：

```http
GET /api/v1/tickets
```

支持分页参数：

```text
page
page_size
```

支持筛选参数：

```text
status
priority
```

例如：

```http
GET /api/v1/tickets?page=1&page_size=20&status=open
```

API 将筛选条件传给 Service，由 Service 决定实际数据范围。

特别注意：

分页参数只决定返回多少数据，不应该影响用户可以访问哪些数据。

权限范围必须由后端确定。

#### 5.5.5 工单详情接口

请求：

```http
GET /api/v1/tickets/{ticket_id}
```

客户端提供工单 ID。

后端通过当前用户的租户和角色确定是否允许读取。

不能因为用户提供了正确的 UUID，就默认其拥有读取权限。

这也是为什么 Service 查询时必须包含 tenant_id 和客户数据范围条件。

#### 5.5.6 更新工单接口

请求：

```http
PATCH /api/v1/tickets/{ticket_id}
```

请求体：

```json
{
  "title": "设备无法启动，需要优先处理"
}
```

该接口只允许具备 `ticket:update` 权限的用户调用。

当前项目还在 Service 层要求调用者属于员工角色。

#### 5.5.7 分配处理人接口

请求：

```http
PATCH /api/v1/tickets/{ticket_id}/assignee
```

请求体：

```json
{
  "assignee_id": "目标员工UUID"
}
```

API 负责校验请求数据、检查权限，并将请求交给 Service。

Service 再验证目标用户是否属于当前租户、是否 active、是否拥有员工角色。

#### 5.5.8 修改工单状态接口

请求：

```http
PATCH /api/v1/tickets/{ticket_id}/status
```

请求体：

```json
{
  "status": "in_progress"
}
```

API 只负责将状态修改请求传递给 Service。

是否合法流转，由 Service 判断。

#### 5.5.9 删除工单接口

请求：

```http
DELETE /api/v1/tickets/{ticket_id}
```

权限：

```text
ticket:delete
```

成功后返回：

```http
204 No Content
```

204 表示请求成功，但响应中不包含内容。

#### 5.5.10 Service 异常转换为 HTTP 响应

Service 使用业务异常，不直接返回 HTTP 响应。

因此，API 需要负责异常转换。

本项目通过 `handle_service_error` 处理 Service 抛出的 ValueError。

主要映射：

| Service 错误                   | HTTP 状态码 |
| ------------------------------ | ----------- |
| 工单不存在                     | 404         |
| 只有工单处理人员才能执行此操作 | 403         |
| 其他业务参数或状态错误         | 400         |

这里需要注意，HTTP 状态码表达的是 HTTP 请求处理结果。

例如：

- 400：请求内容或业务参数不符合要求。
- 401：尚未通过身份认证。
- 403：身份已识别，但没有执行操作的权限。
- 404：目标资源不存在，或者按照当前查询范围不可访问。
- 422：请求数据不符合 Schema 校验。
- 204：操作成功且无响应正文。

认证依赖和 RBAC 依赖会在进入具体业务逻辑前执行，因此 401、403 不一定来自 `handle_service_error`。

#### 5.5.11 为什么 API 不直接写 SQL？

错误方式：

```python
@router.get("/{ticket_id}")
async def get_ticket(...):
    result = await db.execute(
        select(Ticket).where(
            Ticket.id == ticket_id
        )
    )
```

这种方式让 API 直接负责数据库查询。

随着业务增加，API 会逐渐混入：

- 租户隔离。
- 客户数据范围。
- 员工身份判断。
- 状态流转。
- 业务异常处理。
- 数据库事务。

最后 Router 会变成一个庞大的业务层。

本项目将这些逻辑交给 Service，保持 API 简洁。

#### 5.5.12 本节 API 验收

已经完成：

- 工单创建 API。
- 工单列表 API。
- 工单详情 API。
- 工单更新 API。
- 工单分配 API。
- 工单状态更新 API。
- 工单删除 API。
- Router 注册。
- 权限依赖。
- Service 异常转换。

### 5.6 工单状态流转与业务规则

#### 5.6.1 为什么需要状态机？

工单并不是创建后就一直保持不变。

在售后业务中，工单会随着处理进度发生变化。

例如：

```text
客户提交问题
    |
    v
等待客服处理
    |
    v
客服开始处理
    |
    v
问题解决
    |
    v
工单关闭
```

如果允许用户直接将状态修改为任意值，就会出现不符合业务流程的数据。

例如：

```text
open -> closed
```

客户刚提交工单，还没有任何客服处理记录，工单就被直接关闭。

这可能造成业务流程混乱。

因此，需要明确状态和状态之间允许的转换关系。

#### 5.6.2 本项目的工单状态

当前定义四种状态：

| 状态        | 含义             |
| ----------- | ---------------- |
| open        | 已创建，等待处理 |
| in_progress | 正在处理         |
| resolved    | 问题已解决       |
| closed      | 工单已关闭       |

各状态的业务含义：

**open**

工单已经创建，但尚未进入实际处理流程。

**in_progress**

客服已经开始处理问题。

**resolved**

问题已经解决，等待关闭。

**closed**

工单已经完成处理，进入关闭状态。

#### 5.6.3 状态转换关系

本项目允许：

```text
open
  |
  v
in_progress
  |
  v
resolved
  |
  v
closed
```

不允许反向流转，也不允许跨状态跳转。

状态转换表：

```python
ALLOWED_STATUS_TRANSITIONS = {
    "open": {"in_progress"},
    "in_progress": {"resolved"},
    "resolved": {"closed"},
    "closed": set(),
}
```

其中：

```python
"closed": set()
```

表示 closed 是终态，当前模型不允许从 closed 转换到其他状态。

#### 5.6.4 为什么使用状态转换表？

一种实现方式是在代码中写大量 if/elif：

```python
if current_status == "open":
    ...
elif current_status == "in_progress":
    ...
elif current_status == "resolved":
    ...
```

随着状态增加，条件判断会越来越复杂。

使用状态转换表，可以把允许的转换关系集中起来。

业务规则与状态处理代码分离，维护起来更直观。

例如未来需要增加：

```text
waiting_customer
```

可以在状态转换表中增加对应关系，再根据业务需求调整 Schema 和数据库 CHECK 约束。

#### 5.6.5 数据库约束与状态机的区别

数据库 CHECK 约束解决：

```text
status 是否属于合法状态集合？
```

Service 状态机解决：

```text
当前状态是否允许转换成目标状态？
```

例如：

```text
closed
```

本身是合法状态。

但：

```text
open -> closed
```

不是允许的状态转换。

所以两者不能互相替代。

#### 5.6.6 状态转换的权限边界

状态合法并不意味着任何用户都可以修改。

本项目规定：

- 客户不能修改工单状态。
- 员工可以根据业务规则推进状态。
- 所有操作必须限制在当前租户。

因此，状态更新至少需要经过三层判断：

```text
身份认证
    |
    v
API 权限检查
    |
    v
Service 员工身份检查
    |
    v
工单租户范围检查
    |
    v
状态转换合法性检查
    |
    v
更新并提交事务
```

这样可以防止客户端绕过业务流程。

#### 5.6.7 当前状态机的边界

当前状态机属于基础版本。

暂时没有实现：

- 工单退回。
- 重新打开已关闭工单。
- 主管强制关闭。
- SLA 超时状态。
- 人工审批后流转。
- 状态变化历史记录。
- 状态变化事件通知。

这些功能并不是当前实现的缺陷，而是当前业务范围的明确边界。

后续在加入 Agent、人工审批和实时事件系统时，可以进一步扩展。

#### 5.6.8 本节验收

已经通过 Service 测试验证：

- open 可以变为 in_progress。
- in_progress 可以变为 resolved。
- resolved 可以变为 closed。
- 不允许非法状态跳转。
- closed 不允许继续流转。
- 客户不能修改工单状态。

### 5.7 工单权限与多租户隔离

#### 5.7.1 为什么认证和授权是两件事？

认证（Authentication）回答：

**当前请求是谁发出的？**

授权（Authorization）回答：

**这个用户是否有权执行当前操作？**

例如：

用户成功登录并获得 JWT，说明系统已经识别了他的身份。

但这不代表他可以：

- 删除工单。
- 修改其他客户的工单。
- 访问其他租户的数据。
- 分配工单。
- 管理员工。

因此，身份认证成功之后，还需要执行权限检查和数据范围检查。

#### 5.7.2 当前工单角色

本项目使用四种基础角色：

| 角色 code  | 展示名称 | 业务身份             |
| ---------- | -------- | -------------------- |
| customer   | 客户     | 提交和查看自己的工单 |
| agent      | 客服     | 处理当前租户工单     |
| supervisor | 主管     | 管理当前租户工单     |
| admin      | 管理员   | 管理当前租户业务     |

角色 code 是程序判断依据。

角色 name 用于界面展示。

例如：

```text
name = 客服
code = agent
```

不能在程序中依赖中文展示名称判断用户角色，因为展示名称可能发生变化。

#### 5.7.3 RBAC 权限模型

项目已经建立 RBAC 权限体系：

```text
User
  |
  | N:M
  |
Role
  |
  | N:M
  |
Permission
```

其中：

- User：用户。
- Role：角色。
- Permission：权限。
- UserRole：用户与角色关联表。
- RolePermission：角色与权限关联表。

工单使用的权限包括：

```text
ticket:read
ticket:create
ticket:update
ticket:delete
```

权限表达具体业务操作。

例如：

```text
ticket:read
```

代表允许执行工单读取操作。

#### 5.7.4 角色与权限的关系

当前测试和业务配置中：

**customer**

拥有：

```text
ticket:read
ticket:create
```

**agent**

拥有：

```text
ticket:read
ticket:create
ticket:update
ticket:delete
```

主管和管理员的角色能力在前面的权限系统中已有配置。

本节重点是工单业务如何使用已有 RBAC 能力，而不是重新设计整个权限系统。

#### 5.7.5 API 权限检查

API 使用已有的 `require_permission` 依赖。

例如：

```python
Depends(
    require_permission("ticket:read")
)
```

当请求进入 API 时，系统会根据当前用户的角色关系查询对应权限。

如果用户没有对应权限，则请求会被拒绝。

这样可以把权限检查集中在依赖层，而不是每个接口重复编写相同代码。

#### 5.7.6 为什么 Service 还需要检查角色？

API 的权限检查和 Service 的业务检查不是重复设计。

它们承担不同职责。

API 权限检查：

```text
当前用户是否拥有 ticket:update？
```

Service 业务检查：

```text
当前用户是否属于允许执行工单修改的员工角色？
```

Service 还负责工单是否属于当前租户、是否属于当前用户的数据范围等业务约束。

特别是未来 Agent Tools 直接调用 Service 时，不会自动经过 FastAPI Router 的依赖注入。

因此，不能把所有业务规则都放在 API。

对于 Service 必须保证的业务不变量，应当在 Service 内再次执行。

#### 5.7.7 客户数据范围控制

客户只能访问自己提交的工单。

例如：

```text
客户 A
  |
  +-- 工单 A1
  +-- 工单 A2

客户 B
  |
  +-- 工单 B1
  +-- 工单 B2
```

客户 A 请求工单 B1 时，即使拥有正确的工单 UUID，也不应该读取成功。

Service 查询时必须增加：

```python
Ticket.customer_id == requester_id
```

这属于数据范围控制。

#### 5.7.8 员工数据范围控制

客服属于员工角色，可以查看当前租户的全部工单。

但这不代表可以查看其他租户的数据。

查询条件仍然必须包含：

```python
Ticket.tenant_id == tenant_id
```

因此：

```text
租户 A 的客服
    |
    +-- 可以查看租户 A 工单
    |
    +-- 不能查看租户 B 工单
```

员工身份并不能突破租户隔离边界。

#### 5.7.9 数据库复合外键作为最后一道防线

业务代码可能存在遗漏。

例如某个接口错误地尝试：

```text
tenant_id = 租户 A
customer_id = 租户 B 的用户
```

如果只依赖 Python 代码检查，遗漏校验时就可能写入非法关联。

本项目通过复合外键约束：

```text
(tenant_id, customer_id)
    ->
(users.tenant_id, users.id)
```

由 PostgreSQL 再次验证用户与工单是否属于同一租户。

这形成了多层防护：

```text
API 权限检查
    |
    v
Service 数据范围检查
    |
    v
数据库复合外键
```

需要注意，数据库外键只能保证关联关系的数据完整性，不能代替用户访问权限判断。

#### 5.7.10 为什么不能相信客户端传入的 tenant_id？

客户端可以修改 HTTP 请求体和查询参数。

例如：

```json
{
  "tenant_id": "其他租户UUID",
  "title": "测试工单"
}
```

如果后端直接使用客户端传入的 tenant_id，就可能产生跨租户数据写入问题。

因此，本项目创建工单时：

```python
tenant_id = current_user.tenant_id
customer_id = current_user.id
```

而不是从客户端请求体获取。

原则：

**租户身份必须来自后端认证上下文，而不是客户端自行声明。**

#### 5.7.11 本节权限验收

已经实现并验证：

- 客户可以创建工单。
- 客户只能查看自己的工单。
- 客服可以查看当前租户工单。
- 客户不能修改工单。
- 客户不能修改工单状态。
- 员工可以修改工单。
- 不允许跨租户访问工单。
- 不允许跨租户关联客户和处理人。
- 工单 API 使用 RBAC 权限依赖。

### 5.8 工单自动化测试

#### 5.8.1 为什么需要自动化测试？

业务代码完成后，需要通过测试验证系统行为。

工单系统涉及：

- 数据库约束。
- 用户认证。
- RBAC 权限。
- 多租户隔离。
- Service 业务规则。
- API 参数校验。
- HTTP 状态码。

只通过 Swagger 或手动发送几次请求，无法覆盖所有边界情况。

因此，本项目使用 pytest 和 HTTPX 对工单系统进行自动化测试。

#### 5.8.2 测试分层

当前测试主要分为三个层次：

```text
数据库模型测试
      |
      v
Service 业务测试
      |
      v
API 接口测试
```

**数据库模型测试**

验证数据库约束是否有效。

**Service 测试**

验证业务规则是否正确。

**API 测试**

验证认证、权限、参数校验和 HTTP 响应是否正确。

这种分层方式可以帮助定位问题。

例如：

- 数据库测试失败，优先检查模型、约束和迁移。
- Service 测试失败，优先检查业务规则。
- API 测试失败，优先检查路由、依赖、请求 Schema 和异常映射。

#### 5.8.3 测试数据库隔离

测试不能直接使用开发数据库。

否则测试数据可能污染真实开发数据。

本项目使用独立测试数据库：

```text
开发数据库：
after_sales_agent

测试数据库：
after_sales_agent_test
```

通过配置：

```text
TEST_DATABASE_URL
```

让测试代码连接独立数据库。

这样开发和测试数据相互隔离。

测试数据库也需要执行 Alembic 迁移，保证表结构与开发数据库一致。

#### 5.8.4 为什么使用 NullPool？

项目使用异步 SQLAlchemy。

pytest-asyncio 会涉及不同测试作用域和事件循环。

如果连接池中的数据库连接跨事件循环复用，可能出现：

```text
attached to a different loop
```

这是异步连接对象与事件循环绑定关系不匹配导致的问题。

本项目测试引擎使用：

```python
from sqlalchemy.pool import NullPool

test_engine = create_async_engine(
    settings.TEST_DATABASE_URL,
    echo=False,
    poolclass=NullPool,
)
```

NullPool 不保留可复用的数据库连接。

每次需要连接时重新建立连接，使用后关闭。

这样可以减少异步测试中连接跨事件循环复用的问题。

代价是连接建立开销增加。

测试环境通常可以接受这种开销，以换取更稳定的测试隔离。

#### 5.8.5 测试 Fixture 的职责

项目使用 Fixture 管理测试资源。

主要包含：

```text
tests/
├── conftest.py
├── fixtures/
│   ├── __init__.py
│   ├── database.py
│   └── auth.py
├── test_auth.py
├── test_ticket.py
└── test_ticket_api.py
```

`database.py` 负责：

- 创建测试数据库引擎。
- 创建测试 Session。
- 覆盖 FastAPI 的 get_db 依赖。
- 提供 HTTPX AsyncClient。

`auth.py` 负责：

- 创建测试租户。
- 创建 customer 角色。
- 创建 agent 角色。
- 创建用户。
- 创建权限关联。
- 生成测试 JWT。
- 提供客户和客服测试用户。

Fixture 的目的不是简单减少代码，而是让测试依赖可以重复创建、隔离和清理。

#### 5.8.6 数据库模型测试

当前数据库模型测试包括：

1. `test_create_ticket_without_assignee`
2. `test_ticket_rejects_cross_tenant_customer`
3. `test_ticket_rejects_cross_tenant_assignee`
4. `test_ticket_rejects_invalid_status`
5. `test_ticket_rejects_invalid_priority`

这些测试分别验证：

- 允许未分配处理人的工单存在。
- 客户不能跨租户关联。
- 处理人不能跨租户关联。
- 状态必须属于允许范围。
- 优先级必须属于允许范围。

#### 5.8.7 Service 业务测试

当前 Service 测试包括：

1. `test_customer_can_only_view_own_ticket`
2. `test_agent_can_view_tenant_ticket`
3. `test_customer_cannot_update_ticket`
4. `test_agent_can_update_ticket`
5. `test_ticket_status_transition`
6. `test_customer_cannot_change_ticket_status`
7. `test_list_tickets_pagination`
8. `test_list_tickets_filter_by_status`

这些测试验证：

- 客户不能读取其他客户的工单。
- 员工可以查看当前租户工单。
- 客户不能修改工单。
- 员工可以修改工单。
- 状态转换规则生效。
- 客户不能修改工单状态。
- 分页结果正确。
- 状态筛选正确。

#### 5.8.8 API 测试

当前工单 API 测试包括：

1. 客户可以创建工单。
2. 客户可以查询工单列表。
3. 客户可以查询自己的工单详情。
4. 未携带 Token 时请求被拒绝。
5. 客户不能修改工单。
6. 员工可以修改工单。
7. 客户不能修改工单状态。
8. 非法请求数据返回 422。
9. 非法分页参数返回 422。

API 测试通过 HTTPX AsyncClient 向 FastAPI 应用发送请求。

例如：

```python
response = await client.get(
    "/api/v1/tickets",
    headers={
        "Authorization": f"Bearer {test_token}"
    },
)
```

这种测试可以验证实际 HTTP 路由、依赖注入和响应行为，而不只是直接调用 Python 函数。

#### 5.8.9 测试过程中遇到的问题

**问题一：UUID object is not subscriptable**

原因：

Fixture 最初返回的是 UUID：

```python
yield tenant_id
```

测试却按照字典使用：

```python
test_tenant["code"]
```

UUID 不能使用字符串索引。

后来将 Fixture 返回结构调整为字典：

```python
yield {
    "id": tenant.id,
    "code": tenant.code,
}
```

这样测试可以分别获取租户 ID 和租户 code。

**问题二：No module named app**

原因：

从项目根目录执行 Python 命令时，Python 导入路径中没有正确包含 backend。

解决方法：

先进入 backend：

```bash
cd backend
```

再执行 pytest、Alembic 或 Python 命令。

**问题三：attached to a different loop**

原因：

异步数据库连接跨事件循环复用。

解决方法：

测试数据库引擎使用 NullPool，避免连接池保留连接供不同事件循环重复使用。

**问题四：测试数据库没有工单表**

原因：

开发数据库和测试数据库是两个独立数据库。

开发数据库已经执行了工单迁移，但测试数据库仍然停留在旧版本。

解决方法：

通过 `ALEMBIC_DATABASE_URL` 将迁移命令指向测试数据库，先将测试数据库标记到原有迁移版本，再执行最新迁移。

不能因为开发数据库已经有表，就假设测试数据库也自动拥有相同结构。

**问题五：Role.name 与 Role.code 混淆**

原因：

程序最初使用 Role.name 判断角色。

但 name 是展示名称，code 才是稳定的程序标识。

解决方法：

统一使用：

```python
role.code
```

判断：

```text
customer
agent
supervisor
admin
```

**问题六：tenant_code 缺失**

原因：

测试辅助函数创建用户时需要租户 code，但 Fixture 返回值或函数调用没有同步传递该字段。

解决方法：

统一调整 `create_test_user` 的参数、返回值和调用位置，保证测试用户数据完整。

#### 5.8.10 为什么不在每个开发步骤后反复测试？

本项目采用分层开发、集中验证的推进方式。

正确的推进顺序是：

```text
完成数据库模型
      |
      v
完成 Schema
      |
      v
完成 Service
      |
      v
完成 API
      |
      v
完成业务规则与权限
      |
      v
集中编写和执行测试
      |
      v
整体验证
```

开发过程中如果出现明确的代码错误、配置问题或阻塞问题，仍然需要及时处理。

但不需要在每个小步骤结束后都重复运行整套测试。

测试应该围绕已经形成的完整功能进行验证，而不是反复验证尚未完成的半成品。

#### 5.8.11 最终测试结果

本节完成后，执行完整测试：

```bash
pytest
```

最终结果：

```text
40 passed
```

<mark>40 passed</mark>

这表示当前测试集中的 40 项测试全部通过。

它证明了当前已覆盖的数据库、Service、API 和认证权限行为符合测试预期。

但需要明确：

40 passed 不代表系统已经完成生产级安全审计，也不代表尚未开发的 Agent、RAG、MCP 和审批功能已经通过测试。

测试结果只能证明当前测试集实际覆盖的内容。

### 5.9 本节总结与架构验收

#### 5.9.1 本节完成的业务能力

本节已经建立完整的基础工单业务系统。

当前具备：

| 能力             | 完成情况 |
| ---------------- | -------- |
| 创建工单         | 已完成   |
| 查询工单详情     | 已完成   |
| 查询工单列表     | 已完成   |
| 分页查询         | 已完成   |
| 状态筛选         | 已完成   |
| 优先级筛选       | 已完成   |
| 修改工单         | 已完成   |
| 分配处理人       | 已完成   |
| 修改工单状态     | 已完成   |
| 删除工单         | 已完成   |
| 客户数据范围控制 | 已完成   |
| 员工数据范围控制 | 已完成   |
| 多租户隔离       | 已完成   |
| 数据库完整性约束 | 已完成   |
| 自动化测试       | 已完成   |

#### 5.9.2 本节最终架构

```text
                   客户端
                     |
                     v
               FastAPI Router
                     |
          +----------+----------+
          |                     |
          v                     v
       JWT认证               RBAC权限
          |                     |
          +----------+----------+
                     |
                     v
                Ticket Service
                     |
       +-------------+-------------+
       |             |             |
       v             v             v
    创建工单       查询工单       修改工单
       |             |             |
       +-------------+-------------+
                     |
                     v
                 SQLAlchemy
                     |
                     v
                 PostgreSQL
```

其中：

- JWT 负责识别当前用户。
- RBAC 负责判断具体操作权限。
- Service 负责业务规则。
- SQLAlchemy 负责 ORM 数据访问。
- PostgreSQL 负责数据持久化和数据库约束。

#### 5.9.3 本节最重要的架构设计决策

**第一，数据库模型与 API Schema 分离。**

数据库结构不应该直接暴露为客户端输入结构。

**第二，业务规则集中在 Service。**

API 和未来 Agent Tools 可以复用同一套业务能力。

**第三，权限检查与数据范围控制分离。**

拥有 ticket:read 权限，并不意味着可以查看所有租户或所有客户的工单。

**第四，多租户隔离必须贯穿整个数据访问链路。**

不能只在 API 层检查一次，而应该在 Service 查询条件和数据库约束中体现。

**第五，状态流转规则必须由业务层控制。**

数据库 CHECK 约束只能保证状态值合法，不能替代状态机。

**第六，测试环境必须与开发环境隔离。**

测试数据库需要独立迁移和独立连接配置。

#### 5.9.4 当前工单业务系统还没有实现什么？

为了明确系统边界，以下能力暂时没有实现：

- 工单操作审计日志。
- 工单状态变化历史表。
- SLA 服务等级协议。
- 自动分配规则。
- 工单超时提醒。
- 工单评论和附件。
- 工单消息通知。
- 软删除与数据归档。
- Agent 自动创建和处理工单。
- Agent 工具调用与执行轨迹。
- 人工审批与可恢复执行。

这些能力将在后续章节中逐步实现。

不要为了提前实现后续能力而破坏当前工单基础业务系统的职责边界。

#### 5.9.5 为 Agent 核心系统提供业务基础

本节最重要的成果，不只是完成了几个 CRUD API，而是形成了一套可以被不同入口复用的工单业务能力。

未来系统将出现两种主要调用入口：

**传统业务 API：**

```text
用户
  |
  v
FastAPI
  |
  v
Ticket Service
  |
  v
PostgreSQL
```

**Agent 工具调用：**

```text
用户
  |
  v
Agent
  |
  v
LangGraph
  |
  v
Agent Tool
  |
  v
Ticket Service
  |
  v
PostgreSQL
```

两种入口共享 Ticket Service。

这意味着 Agent 不需要重新实现创建工单、查询工单、修改工单和状态流转逻辑。

它只需要理解用户意图，决定是否调用相应工具，并将工具结果组织成自然语言回复。

这也是本节对整个企业级 Agent 项目最重要的价值。

#### 5.9.6 本节实践验收记录

本节最终验收情况：

| 验收项             | 结果      |
| ------------------ | --------- |
| Ticket ORM 模型    | 通过      |
| 工单数据库迁移     | 通过      |
| 数据库复合外键     | 通过      |
| CHECK 约束         | 通过      |
| Schema 定义        | 完成      |
| Service 业务方法   | 完成      |
| API 路由           | 完成      |
| 工单状态流转       | 通过      |
| RBAC 权限控制      | 通过      |
| 多租户隔离         | 通过      |
| 数据库测试         | 通过      |
| Service 测试       | 通过      |
| API 测试           | 通过      |
| 完整 pytest 测试集 | 40 passed |

## 6. Agent 核心系统

### 6.1 Agent 核心系统整体架构设计

#### 6.1.1 为什么需要独立的 Agent 核心系统？

前面的章节已经完成了企业级售后工单系统的基础能力：

- 用户认证与身份验证
- 多租户数据隔离
- RBAC 角色权限控制
- 工单数据库模型
- 工单 CRUD 操作
- 工单状态流转
- 工单业务服务层

这些能力解决的是传统业务系统的问题。

但是，传统业务接口通常采用固定的调用方式：

```text
用户请求
   ↓
API 接口
   ↓
Service
   ↓
Mapper
   ↓
Database
   ↓
返回结果
```

这种方式适合明确、固定的业务操作。

而 AI Agent 需要处理更加灵活的用户请求。

例如：

用户输入：

> 帮我查询一下最近创建的工单，并看看有没有需要优先处理的高优先级工单。

Agent 需要完成：

1. 理解用户意图。
2. 判断需要调用哪些工具。
3. 调用工单查询工具。
4. 获取数据库中的真实业务数据。
5. 根据查询结果组织回答。
6. 将最终结果返回给用户。

因此，我们需要在传统业务系统之上增加独立的 Agent 核心系统。

#### 6.1.2 Agent 核心系统的职责

Agent 核心系统主要负责：

| 模块        | 职责                           |
| ----------- | ------------------------------ |
| State       | 保存 Agent 执行过程中的状态    |
| Context     | 提供当前执行所需的运行时上下文 |
| Prompt      | 定义模型的行为规则             |
| Model       | 管理大语言模型                 |
| Node        | 定义 Agent 工作流中的执行节点  |
| Tools       | 提供 Agent 可以调用的业务工具  |
| Graph       | 定义节点之间的执行关系         |
| Application | 封装 Agent 的调用入口          |

需要注意：

Agent 不应该直接操作数据库，也不应该绕过原有业务 Service。

Agent 应当通过 Tools 调用已有的业务 Service，从而复用原有的权限校验、业务规则和数据访问逻辑。

#### 6.1.3 Agent 核心系统整体架构

```text
FastAPI
   │
   ▼
Agent API
   │
   ▼
TicketAgentApplication
   │
   ▼
LangGraph
   │
   ├── Agent Node
   │      │
   │      ▼
   │     LLM
   │      │
   │      ▼
   │   Tool Calls
   │
   ├── Tool Node
   │      │
   │      ▼
   │   Ticket Tools
   │      │
   │      ▼
   │   Ticket Service
   │      │
   │      ▼
   │   Database
   │
   ├── Complete Node
   │
   └── Error Node
```

这里各个技术的定位：

- LangChain：负责模型、Prompt、消息和工具等组件的抽象。
- LangGraph：负责 Agent 状态管理、节点编排和工作流执行。
- Deep Agents：后续用于扩展更高级的 Agent Harness 能力。

当前阶段主要使用 LangChain 和 LangGraph 构建基础 Agent，尚未将 Deep Agents 引入运行链路。

### 6.2 Agent State 与 Context

#### 6.2.1 什么是 State？

State 是 Agent 在执行过程中维护的状态数据。

Agent 并不是简单地调用一次模型就结束，而是可能经历多轮模型调用和工具调用。

例如：

```text
用户提出问题
   ↓
模型判断需要查询工单
   ↓
调用查询工具
   ↓
获得工具执行结果
   ↓
模型根据工具结果继续回答
   ↓
任务完成
```

在这个过程中，Agent 需要保存：

- 用户消息
- 模型回复
- 工具调用消息
- 工具执行结果
- 当前任务状态
- 当前处理的工单 ID
- 执行过程中产生的错误

这些信息需要通过 State 统一管理。

#### 6.2.2 TicketAgentState

文件：

```
app/agents/ticket_agent/state.py
from typing import Annotated, Literal
from langchain_core.messages import AnyMessage
from langgraph.graph import add_messages
from typing_extensions import TypedDict


class TicketAgentState(TypedDict):
    """售后工单 Agent 的执行状态。"""

    # 消息列表，使用 add_messages 合并新消息
    messages: Annotated[list[AnyMessage], add_messages]

    # 当前识别出的用户意图
    intent: str | None

    # 当前处理的工单 ID
    ticket_id: str | None

    # 当前任务状态
    task_status: Literal[
        "pending",
        "running",
        "completed",
        "failed",
    ]

    # 错误信息
    error: str | None
```

#### 6.2.3 为什么 messages 使用 add_messages？

普通 TypedDict 字段在状态更新时通常采用覆盖行为。

例如：

```python
return {
    "messages": [response]
}
```

如果直接覆盖，之前的用户消息可能会丢失。

LangGraph 提供了状态归约器（Reducer），用于定义状态更新规则。

```python
messages: Annotated[list[AnyMessage], add_messages]
```

这里的 add_messages 表示：

- 保留原有消息。
- 合并新消息。
- 根据消息 ID 处理消息更新。

这样才能维持完整的对话和工具调用历史。

#### 6.2.4 什么是 Context？

State 与 Context 的区别：

| 对比     | State                   | Context                          |
| -------- | ----------------------- | -------------------------------- |
| 作用     | 保存执行状态            | 提供运行时依赖                   |
| 典型数据 | 消息、任务状态、工单 ID | 数据库 Session、用户 ID、租户 ID |
| 生命周期 | 随 Graph 执行更新       | 随本次运行传入                   |
| 更新方式 | 通过节点返回值更新      | 由调用方提供                     |

State 关注：

> Agent 当前执行到了什么状态？

Context 关注：

> Agent 当前可以使用哪些运行时资源？

#### 6.2.5 TicketAgentContext

文件：

```
app/agents/ticket_agent/context/runtime.py
import asyncio

from dataclasses import dataclass, field
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession


@dataclass
class TicketAgentContext:
    """Agent 运行时上下文。"""

    # 当前请求使用的数据库 Session
    db: AsyncSession

    # 当前用户所属租户
    tenant_id: UUID

    # 当前登录用户
    user_id: UUID

    # 数据库并发访问锁
    db_lock: asyncio.Lock = field(
        default_factory=asyncio.Lock,
        repr=False,
    )
```

为什么 Context 中需要这些信息？

1. db：让工具能够访问当前请求的数据库会话。
2. tenant_id：保证数据查询具有租户范围。
3. user_id：确定当前操作人的身份。
4. db_lock：协调同一次 Agent 执行中对共享数据库 Session 的访问。

数据库 Session 不应该被多个并发任务无保护地同时使用，因此这里使用 asyncio.Lock 进行协调。

需要注意：Context 不是用户授权机制本身。真正的权限判断仍然应该由业务权限系统完成。

### 6.3 Agent Graph 与 Node

#### 6.3.1 什么是 Node？

Node 是 LangGraph 中的执行节点。

一个 Node 通常接收当前 State，并返回需要更新的状态字段。

例如：

```python
async def example_node(state):
    return {
        "task_status": "running"
    }
```

Node 不一定是 AI 节点。

它可以执行：

- 模型调用
- 工具调用
- 数据处理
- 业务判断
- 错误处理
- 任务完成处理

#### 6.3.2 Agent Node

文件：

```
app/agents/ticket_agent/nodes/agent_node.py
import logging

from langchain_core.runnables import Runnable
from app.agents.ticket_agent.state import TicketAgentState

logger = logging.getLogger(__name__)


def create_agent_node(agent_runnable: Runnable):
    """
    创建 Agent 模型节点。

    agent_runnable:
        LangChain Prompt 与 ChatModel 组合后的 Runnable。
    """

    async def agent_node(state: TicketAgentState):
        try:
            response = await agent_runnable.ainvoke(
                {
                    "messages": state["messages"],
                }
            )

        except Exception:
            logger.exception(
                "Ticket Agent model invocation failed"
            )

            return {
                "task_status": "failed",
                "error": "模型服务暂时不可用，请稍后重试。",
            }

        return {
            "messages": [response],
            "task_status": "running",
            "error": None,
        }

    return agent_node
```

这里采用工厂函数：

```python
create_agent_node(agent_runnable)
```

而不是直接定义一个固定节点。

这样可以将模型 Runnable 作为依赖传入，降低节点与具体模型实现之间的耦合，也便于测试时替换为 Mock Runnable。

#### 6.3.3 Complete Node

文件：

```
app/agents/ticket_agent/nodes/complete_node.py
```

Complete Node 负责标记任务成功完成。

它的主要职责是：

- 更新任务状态。
- 清理错误信息。
- 结束当前 Agent 工作流。

#### 6.3.4 Error Node

文件：

```
app/agents/ticket_agent/nodes/error_node.py
```

Error Node 负责处理 Agent 执行失败的情况。

它主要负责：

- 读取 State 中的错误信息。
- 生成用户可以理解的错误回复。
- 将任务标记为 failed。

为什么不直接把 Python 异常返回给用户？

因为内部异常可能包含数据库地址、代码路径、SQL 语句或其他敏感信息。

生产系统应当记录详细异常日志，对外返回经过处理的错误信息。

#### 6.3.5 什么是 Graph？

Graph 是由多个 Node 和连接关系组成的工作流。

它决定：

- 从哪个节点开始。
- 节点执行完成后进入哪里。
- 什么条件下调用工具。
- 什么条件下结束。
- 什么条件下进入错误处理。

#### 6.3.6 Graph 的整体流程

```text
START
  │
  ▼
Agent Node
  │
  ▼
判断执行结果
  │
  ├── task_status == failed
  │        │
  │        ▼
  │      Error Node
  │        │
  │        ▼
  │       END
  │
  ├── 存在工具调用
  │        │
  │        ▼
  │      Tool Node
  │        │
  │        └───────► Agent Node
  │
  └── 没有工具调用
           │
           ▼
       Complete Node
           │
           ▼
          END
```

#### 6.3.7 Graph 的核心实现

文件：

```
app/agents/ticket_agent/graph.py
```

核心逻辑：

```python
def route_after_agent(state):
    """决定 Agent 节点执行后的下一步。"""

    if state.get("task_status") == "failed":
        return "error"

    return tools_condition(state)
```

这里使用：

```python
tools_condition(state)
```

它会检查最近的 AIMessage 是否包含工具调用。

如果有工具调用，就进入 tools 节点；如果没有，则结束工具分支。

Graph 构建时使用：

```python
graph = StateGraph(
    TicketAgentState,
    context_schema=TicketAgentContext,
)
```

注册节点：

```python
graph.add_node("agent", agent_node)
graph.add_node("tools", ToolNode(TICKET_TOOLS))
graph.add_node("complete", complete_node)
graph.add_node("error", error_node)
```

定义执行关系：

```python
graph.add_edge(START, "agent")

graph.add_conditional_edges(
    "agent",
    route_after_agent,
    {
        "tools": "tools",
        END: "complete",
        "error": "error",
    },
)

graph.add_edge("error", END)
graph.add_edge("tools", "agent")
graph.add_edge("complete", END)
```

最后：

```python
return graph.compile()
```

compile() 将 Graph 定义编译为可以执行的 Runnable。

注意：

Graph 中的边决定工作流的执行顺序，而 State 负责在节点之间传递和更新数据。

### 6.4 Agent Tools 与业务 Service 集成

#### 6.4.1 为什么 Agent 需要 Tools？

大语言模型本身并不能直接访问我们的业务数据库。

例如，用户说：

> 帮我查询一下工单 123 的状态。

模型可以理解用户意图，但不能凭空知道数据库中的真实工单状态。

因此需要给模型提供 Tools。

Tool 是模型能够调用的外部能力接口。

常见的企业级 Agent Tool 包括：

- 查询工单
- 创建工单
- 修改工单
- 修改工单状态
- 查询订单
- 查询物流
- 申请退款

#### 6.4.2 Tool 与 Service 的区别

这是整个 Agent 系统中非常重要的分层设计。

| 层级                | 职责                   |
| ------------------- | ---------------------- |
| Tool                | 将业务能力暴露给 Agent |
| Service             | 实现真正的业务逻辑     |
| Mapper / Repository | 负责数据库访问         |
| Database            | 保存业务数据           |

例如：

```text
LLM
 │
 ▼
get_ticket_tool
 │
 ▼
ticket_service.get_ticket
 │
 ▼
ticket_mapper
 │
 ▼
PostgreSQL
```

为什么不让 Tool 直接操作数据库？

因为这样会导致业务逻辑分散在 Agent 层。

将 Tool 与 Service 分离，可以让：

- 普通 API 和 Agent 复用同一套业务逻辑。
- 权限校验保持统一。
- 业务规则不会因为调用入口不同而出现差异。
- Tool 更容易进行单元测试。

#### 6.4.3 当前 Agent 提供的五个 Tools

文件：

```
app/agents/ticket_agent/tools/ticket_tools.py
```

| Tool                      | 功能         |
| ------------------------- | ------------ |
| get_ticket_tool           | 查询单个工单 |
| list_tickets_tool         | 分页查询工单 |
| create_ticket_tool        | 创建工单     |
| update_ticket_tool        | 修改工单信息 |
| change_ticket_status_tool | 修改工单状态 |

当前没有提供删除工单 Tool。

#### 6.4.4 为什么需要 Pydantic Input Schema？

Tool 不应该接受任意格式的参数。

例如：

```python
class ListTicketsInput(BaseModel):
    page: int = Field(default=1, ge=1)

    page_size: int = Field(
        default=20,
        ge=1,
        le=100,
    )

    status: str | None = None
    priority: str | None = None
```

这样可以保证：

- page 至少为 1。
- page_size 至少为 1。
- page_size 最大为 100。
- 参数类型受到约束。

注意：当前分页默认值是 20，而不是 10。

通过 Pydantic Schema，模型能够了解 Tool 的参数结构，调用时也可以进行参数验证。

#### 6.4.5 Tool 如何获取 Context？

LangChain 的 Tool 可以通过运行时上下文获取当前用户和数据库 Session。

核心逻辑：

```python
runtime.context.db
runtime.context.tenant_id
runtime.context.user_id
```

Tool 不应该相信模型自己提供的 tenant_id 或 user_id。

因为这些属于服务端认证上下文，必须来自当前请求的可信身份信息。

#### 6.4.6 Tool 的权限控制

企业级 Agent 必须考虑权限问题。

例如：

- 客户可以创建自己的工单。
- 客户只能查看自己有权访问的工单。
- 客户不能随意修改工单状态。
- 客服人员可以根据角色和权限执行相应操作。

因此 Tool 调用业务 Service 时，必须使用当前用户身份执行权限校验。

权限不足时返回结构化错误，而不是绕过权限限制。

#### 6.4.7 Tool 错误处理

当前 Tool 对不同错误进行区分：

- PermissionError：权限不足。
- ValueError：业务规则或参数错误。

可以将错误组织为结构化结果，例如：

```python
{
    "success": False,
    "error": {
        "code": "permission_denied",
        "message": "当前用户没有执行该操作的权限。",
    },
}
```

这样模型可以根据工具结果向用户解释问题。

### 6.5 Agent Application 与完整调用流程

#### 6.5.1 为什么需要 Application？

Graph 负责工作流编排，但不应该让 API 接口直接负责构建 State、传递 Context 和调用 Graph。

因此需要 Application 层。

Application 是 Agent 的应用入口，负责：

- 初始化 Agent State。
- 接收当前请求的 Context。
- 调用 Graph。
- 获取最终执行结果。
- 将结果交给 API 层处理。

#### 6.5.2 Agent Application 的执行逻辑

文件：

```
app/agents/ticket_agent/application.py
from langchain_core.messages import HumanMessage


async def run_ticket_agent(
    graph,
    message,
    context,
):
    """执行售后工单 Agent。"""

    initial_state = {
        "messages": [
            HumanMessage(content=message)
        ],
        "intent": None,
        "ticket_id": None,
        "task_status": "pending",
        "error": None,
    }

    result = await graph.ainvoke(
        initial_state,
        context=context,
        config={
            "recursion_limit": 20,
        },
    )

    return result
```

#### 6.5.3 为什么使用 ainvoke()？

LangGraph 提供不同的调用方式。

- invoke()：同步执行。
- ainvoke()：异步执行。
- stream()：同步流式执行。
- astream()：异步流式执行。

当前项目使用 FastAPI 异步接口和 SQLAlchemy AsyncSession，因此采用 ainvoke()。

#### 6.5.4 为什么设置 recursion_limit？

```python
config={
    "recursion_limit": 20,
}
```

Agent 可能反复执行：

```text
Agent
  ↓
Tool
  ↓
Agent
  ↓
Tool
  ↓
Agent
```

如果模型持续调用工具，工作流可能一直循环。

recursion_limit 用于限制 Graph 的执行步骤，防止工作流无限执行。

它不是模型调用次数、Token 数量或业务重试次数的精确替代品。

#### 6.5.5 从接口到数据库再返回接口的完整流程

```text
用户
 │
 ▼
POST /api/v1/agent/chat
 │
 ▼
FastAPI 路由
 │
 ├── 获取 JWT 用户身份
 ├── 获取 tenant_id
 └── 获取数据库 Session
 │
 ▼
构建 TicketAgentContext
 │
 ▼
TicketAgentApplication
 │
 ▼
run_ticket_agent()
 │
 ▼
LangGraph
 │
 ▼
Agent Node
 │
 ▼
LLM
 │
 ├── 不需要工具
 │       │
 │       ▼
 │   Complete Node
 │
 └── 需要工具
         │
         ▼
       Tool Node
         │
         ▼
     Ticket Tool
         │
         ▼
     Ticket Service
         │
         ▼
      Mapper
         │
         ▼
     PostgreSQL
         │
         ▼
      Tool Result
         │
         ▼
      Agent Node
         │
         ▼
      LLM 生成最终回复
         │
         ▼
     Complete Node
         │
         ▼
    Graph 返回结果
         │
         ▼
    Application
         │
         ▼
    FastAPI 响应
         │
         ▼
        用户
```

需要理解：

Agent 不会直接返回数据库中的原始对象给用户。

通常是 Tool 将业务结果返回给模型，再由模型组织自然语言回复，最后由 API 层进行响应封装。

### 6.6 Agent 异常处理与执行控制

#### 6.6.1 为什么需要异常处理？

Agent 的执行过程中存在多个外部依赖：

- LLM 服务
- 数据库
- 业务 Service
- Tool 调用
- LangGraph 工作流

任意一个环节出现异常，都可能影响整个任务。

因此不能只依赖 Python 默认异常处理。

#### 6.6.2 Agent Node 的异常处理

当前实现中，模型调用异常会被捕获：

```python
try:
    response = await agent_runnable.ainvoke(
        {
            "messages": state["messages"],
        }
    )

except Exception:
    logger.exception(
        "Ticket Agent model invocation failed"
    )

    return {
        "task_status": "failed",
        "error": "模型服务暂时不可用，请稍后重试。",
    }
```

这里区分两种信息：

- 日志：记录详细异常，方便开发人员排查。
- State.error：保存经过处理的错误信息，供后续节点使用。

#### 6.6.3 Error Node 的作用

当 Agent Node 返回：

```python
{
    "task_status": "failed",
    "error": "模型服务暂时不可用，请稍后重试。",
}
```

Graph 会通过条件路由进入 Error Node。

Error Node 负责将错误状态转换为用户可以理解的回复。

#### 6.6.4 工具业务错误与系统异常的区别

这两类错误不能混为一谈。

例如：

客户尝试关闭一个没有权限关闭的工单。

这属于业务权限错误，不一定意味着整个 Agent 执行失败。

工具可以返回：

```text
success = false
error_code = permission_denied
```

模型读取工具结果后，可以向用户解释为什么操作失败。

而如果数据库连接彻底中断，则可能属于系统异常，需要进一步处理。

#### 6.6.5 当前执行控制能力与后续待完善能力

当前已经实现：

- Agent Node 模型调用异常捕获。
- Error Node 错误处理。
- 任务状态标记。
- Graph 条件路由。
- recursion_limit 执行限制。

需要注意：

当前并没有实现完整的自动重试机制、人工审批机制和断点恢复机制。

这些属于后续企业级 Agent 进阶能力，不能因为设置了 recursion_limit 就认为已经具备自动重试能力。

### 6.7 Agent 系统的模块组织与职责边界

#### 6.7.1 当前目录结构

```text
app/
└── agents/
    └── ticket_agent/
        ├── state.py
        ├── prompts.py
        ├── graph.py
        ├── application.py
        ├── model.py
        │
        ├── context/
        │   ├── __init__.py
        │   └── runtime.py
        │
        ├── nodes/
        │   ├── __init__.py
        │   ├── agent_node.py
        │   ├── complete_node.py
        │   └── error_node.py
        │
        └── tools/
            ├── __init__.py
            └── ticket_tools.py
```

#### 6.7.2 为什么 Context 要独立成目录？

Context 是 Agent 的运行时依赖管理模块。

随着系统发展，可能会出现：

- 用户上下文
- 租户上下文
- 数据库上下文
- 权限上下文
- 外部服务上下文

因此将 Context 独立成目录，可以让运行时依赖保持清晰。

不能因为目前只有一个 runtime.py，就认为 context 目录没有价值。

#### 6.7.3 为什么 Node 要独立成目录？

Node 是 Graph 的组成部分。

不同 Node 可能承担不同职责：

- Agent Node：调用模型。
- Complete Node：处理正常结束。
- Error Node：处理异常结束。
- 后续还可能增加审批、规划、检索等节点。

将 Node 独立管理，可以避免 Graph 文件中混入大量业务执行逻辑。

#### 6.7.4 为什么 Tools 不放在 Service 目录？

两者的职责不同：

Service 是业务层，面向整个业务系统。

Tool 是 Agent 能力层，负责将业务能力转换为模型可以理解和调用的工具。

因此：

```text
Agent Tool
    │
    ▼
Business Service
    │
    ▼
Mapper
    │
    ▼
Database
```

这是合理的依赖方向。

### 6.8 Agent 测试与最终验收

#### 6.8.1 为什么需要 Agent 专项测试？

传统业务测试主要验证：

- API 是否正确。
- Service 是否正确。
- 数据库操作是否正确。
- 权限控制是否正确。

但 Agent 还需要验证：

- Graph 是否按照预期执行。
- Agent Node 是否正确调用模型。
- Tool 是否正确注册和调用。
- 工具调用结果是否能返回模型。
- Application 是否正确传递 State 和 Context。
- 完整 Agent 链路能否完成业务操作。

因此需要独立的 Agent 测试体系。

#### 6.8.2 Agent 测试目录

```text
tests/
└── agents/
    └── ticket_agent/
        ├── __init__.py
        ├── conftest.py
        ├── test_graph.py
        ├── test_nodes.py
        ├── test_tools.py
        ├── test_application.py
        └── test_integration.py
```

#### 6.8.3 Mock Model 的作用

Agent 测试不应该每次都依赖真实的大语言模型。

真实模型测试存在以下问题：

- 需要 API Key。
- 可能产生费用。
- 网络不稳定。
- 模型输出存在随机性。
- 测试结果不容易复现。

因此可以使用 Mock Model 模拟模型响应。

例如：

```python
from langchain_core.messages import AIMessage
from langchain_core.runnables import RunnableLambda


async def fake_model_response(input_value):
    return AIMessage(
        content="已为你查询工单信息。"
    )


fake_model = RunnableLambda(
    func=lambda input_value: None,
    afunc=fake_model_response,
)
```

这里的 RunnableLambda 用于构建可被异步调用的测试 Runnable。

注意：当前安装的 LangChain Core 版本要求提供 func 参数，即使测试使用的是 afunc。

#### 6.8.4 Graph 测试

文件：

```
tests/agents/ticket_agent/test_graph.py
```

主要验证：

- Graph 是否能够正常构建。
- 正常对话是否能够完成。
- 模型响应是否能够进入正确节点。
- 工具调用流程是否正确。
- Graph 是否返回预期状态。

#### 6.8.5 Node 测试

文件：

```
tests/agents/ticket_agent/test_nodes.py
```

主要验证：

- Agent Node 是否正确调用 Runnable。
- 模型消息是否正确写入 State。
- 模型调用异常是否被捕获。
- 异常发生后是否正确标记 failed。

#### 6.8.6 Tools 测试

文件：

```
tests/agents/ticket_agent/test_tools.py
```

主要验证：

- Tool 参数 Schema。
- 默认值和参数边界。
- Tool 是否正确获取运行时 Context。
- Tool 是否调用正确的业务逻辑。
- 权限不足时是否返回对应错误。

#### 6.8.7 Application 测试

文件：

```
tests/agents/ticket_agent/test_application.py
```

主要验证：

- Application 是否正确初始化 State。
- 用户消息是否正确封装为 HumanMessage。
- Context 是否传入 Graph。
- recursion_limit 是否正确设置。
- 是否正确返回 Graph 执行结果。

#### 6.8.8 Integration 测试

文件：

```
tests/agents/ticket_agent/test_integration.py
```

集成测试重点验证多个模块组合之后能否正常工作。

例如：

**场景一：Agent 创建工单**

```text
用户提出创建工单请求
    ↓
Agent 调用 create_ticket_tool
    ↓
Tool 调用 Ticket Service
    ↓
Service 创建工单
    ↓
数据库提交
    ↓
工具返回结果
    ↓
Agent 生成最终回复
```

**场景二：客户尝试修改无权修改的工单状态**

```text
客户提出状态变更请求
    ↓
Agent 调用 change_ticket_status_tool
    ↓
Tool 执行权限校验
    ↓
发现权限不足
    ↓
返回 permission_denied
    ↓
工单状态保持不变
```

这个测试非常重要。

它证明 Agent 不能因为拥有工具调用能力，就绕过原有业务权限系统。

#### 6.8.9 最终测试结果

本阶段执行测试后得到：

```text
21 passed, 17 warnings in 0.53s
```

结果说明：

- 21 个 Agent 测试全部通过。
- 当前没有测试失败。
- 存在 17 个 DeprecationWarning。

警告来源：

```text
langsmith/_internal/_beta_decorator.py:92
```

具体是：

```python
asyncio.iscoroutinefunction(func)
```

这是 LangSmith 依赖在 Python 3.14 环境下使用已弃用 API 引起的警告。

目前决定暂时不处理该依赖兼容问题，不通过过滤 warning 的方式隐藏问题。后续再单独处理。

#### 6.8.10 第六部分最终验收

本阶段完成的内容：

| 验收项目        | 结果 |
| --------------- | ---- |
| Agent State     | 完成 |
| Agent Context   | 完成 |
| Agent Nodes     | 完成 |
| LangGraph Graph | 完成 |
| Agent Tools     | 完成 |
| Service 集成    | 完成 |
| Application     | 完成 |
| 错误处理        | 完成 |
| Graph 执行限制  | 完成 |
| Agent 单元测试  | 通过 |
| Agent 集成测试  | 通过 |

最终测试：

```text
21 passed
```

### 6.9 本章总结

本章完成了企业级售后工单 Agent 的基础核心系统。

我们从传统业务系统出发，在已有的用户认证、租户隔离、权限控制和工单 Service 之上，构建了一个基于 LangChain 与 LangGraph 的 Agent。

本章最重要的设计原则：

1. State 与 Context 分离：执行状态和运行时依赖不应该混在一起。
2. Node 与 Graph 分离：节点负责执行，Graph 负责编排。
3. Tool 与 Service 分离：Tool 暴露业务能力，Service 实现业务规则。
4. Agent 与数据库隔离：Agent 不应该绕过业务层直接操作数据库。
5. 权限必须由服务端控制：不能信任模型提供的用户身份或租户信息。
6. Application 负责统一执行入口：API 不应该承担 Graph 的内部编排职责。
7. 测试必须覆盖完整调用链：不能只验证单个函数能够运行。

当前系统已经具备基础的工具调用型 Agent 能力，但还不具备完整的企业级 Agent Harness 能力。

后续需要继续解决：

- 复杂任务规划
- 多 Agent 协作
- Middleware
- 长期记忆
- 文件系统
- 人工审批
- 长时间任务执行
- Checkpoint 与断点恢复
- 更完善的可观测性和评估体系

## 7. LangSmith 接入与 Agent 追踪

### 7.1 一次工单查询如何被追踪

LangSmith 的 Trace 记录一次 Agent 执行。Trace 中的每个 Run 对应一次操作，例如执行 LangGraph 图、调用模型或执行工具。展开调用树，可以看到父子关系，并逐项检查输入、输出和耗时。

本项目用已有的 `POST /api/v1/agent/chat` 验证追踪。FastAPI 根据已认证的用户构建 Agent 上下文，LangGraph 执行工单工具，LangSmith 记录这次执行的调用树。

### 7.2 配置并启动后端

在项目根目录的 `.env` 中填写以下配置，用自己的 LangSmith Key 替换占位符。

```dotenv
LANGSMITH_API_KEY=your_langsmith_api_key
LANGSMITH_TRACING=true
LANGSMITH_PROJECT=after-sales-agent-dev
LANGSMITH_ENDPOINT=https://api.smith.langchain.com
```

| 配置 | 用途 |
| --- | --- |
| `LANGSMITH_API_KEY` | 向 LangSmith 上报 Trace 时使用的凭据 |
| `LANGSMITH_TRACING` | 开启追踪 |
| `LANGSMITH_PROJECT` | Trace 所归属的项目名 |
| `LANGSMITH_ENDPOINT` | LangSmith API 地址。使用示例中的默认地址时可以省略此项 |

项目在 `main.py` 中调用 `load_dotenv()`，将本地 `.env` 的变量加载到进程环境，已有环境变量优先。Pydantic 的 `Settings` 负责把数据库和 JWT 等配置读入设置对象。LangSmith SDK 从进程环境读取自己的变量。

启动 PostgreSQL，然后从项目的后端目录运行以下命令。当前入口会加载本地环境文件，启动命令可以省略 `--env-file`。

```bash
uv run uvicorn app.main:app --reload
```

### 7.3 用 Swagger UI 触发工单查询

1. 打开 FastAPI 的 http://127.0.0.1:8000/docs，使用测试账号调用 `POST /api/v1/auth/login`，复制响应中的 `access_token`。
2. 点击 **Authorize**，在 Bearer 认证框中填入访问令牌。
3. 执行 `POST /api/v1/agent/chat`，请求体如下。

```json
{
  "message": "查询我的工单"
}
```

接口的响应包含 `response` 和 `task_status`。随后打开 LangSmith 的 Tracing Projects，进入环境变量指定的项目，按请求时间找到这次执行。

### 7.4 读懂 Trace 调用树

1. 展开 LangGraph 的执行记录，定位模型调用，查看模型返回的工具请求及参数。
2. 找到工单列表工具 `list_tickets_tool`，检查查询结果与工具调用耗时。工具从服务端上下文获取用户和租户，工单查询由业务服务执行。
3. 查看工具结束后的模型调用，确认最终回复是如何根据工具结果生成的。排查慢请求时，对比模型和工具各自的耗时。

如果项目里没有这条 Trace，先检查后端启动进程是否加载了 `LANGSMITH_TRACING` 和 API Key，然后核对项目名与 API 地址。复现实验使用测试工单，分享 Trace 截图前应脱敏消息和工具结果。

### 7.5 实践验收

| 验收项 | 结果 |
| --- | --- |
| 在 Swagger UI 提交「查询我的工单」 | 已完成 |
| 在 LangSmith 找到对应 Trace | 已完成 |
| 展开模型调用和工单查询工具 | 已完成 |
| 查看调用结果与耗时 | 已完成 |

## 8. React 首版与前后端联调

### 8.1 页面与目录

React 和 TypeScript 负责编写页面，Vite 提供开发服务。React Router 负责页面导航和受保护路由。入口 `App.tsx` 组合路由和会话 Provider，路由表放在 `app/routes.tsx`，工作台布局放在 `layouts/`。登录、工单和 Agent 分别放在 `features/` 下的业务目录中，各自维护页面与 API。通用 HTTP 请求和错误处理由 `shared/http.ts` 提供。

| 路由 | 页面 |
| --- | --- |
| `/login` | 租户账号登录 |
| `/tickets` | 工单列表，支持按状态和优先级筛选及分页 |
| `/tickets/new` | 手动创建工单 |
| `/tickets/:ticketId` | 工单详情 |
| `/agent` | Agent 对话 |

工单筛选和页码写入 URL，刷新时会按同样的条件重新加载。会话通过 React Context 提供给页面。未登录时，路由守卫跳转到登录页，登录后回到原路径。

### 8.2 登录、请求与数据写入

1. 登录页调用 `POST /api/v1/auth/login`，取得访问令牌并存入当前标签页的 `sessionStorage`。
2. 前端使用原生 `fetch` 请求同源的 `/api/v1`。Vite 在开发环境将 `/api` 转发给 FastAPI，受保护请求携带 Bearer Token。收到 401 时清理会话，路由守卫引导用户重新登录。
3. 在 Agent 页面发送创建请求时，前端调用 `POST /api/v1/agent/chat`。LangGraph 通过工单工具和服务层写入数据库。
4. 返回工单列表时，页面重新通过 `GET /api/v1/tickets` 读取数据。将列表中的新工单与对话结果对应起来，即可验证数据已写入并能被当前用户查询。

### 8.3 实践验收

本地浏览器实测通过。通过 Agent 发起创建后，返回工单列表可看到新工单。这次联调验证了从 React 登录会话、Agent API 和工单工具写入，到列表重新读取的完整流程。`npm run build` 和 `npm run lint` 均已通过。

## 9. Agent Run 生命周期与后台执行

### 9.1 Run 是什么？

先想一个你马上就会遇到的场景。你在 Swagger 点一次「查询我的工单」，模型要跑十几秒才吐出回答。等的时候你不小心关掉了页面——

关掉的那一瞬间，这次执行就彻底没了。服务器那边可能已经查完了工单，答案都生成了，但 HTTP 连接断了，结果没地方送。数据库里不留任何痕迹，LangSmith 里倒是有一条 Trace，可那是给开发者排查用的，用户拿不到答案。

问题出在哪？出在这次 Agent 执行从头到尾都活在那个 HTTP 请求里，请求一断，执行就跟着断了。

所以要给这次执行「留个底」。留的这个底就叫 **Run**：一次 Agent 任务从头到尾的完整执行记录，本质上是数据库里的一行，带唯一编号（`run_id`）和自己的状态（排队中 → 执行中 → 成功/失败）。类比电商里的「订单」：用户点「购买」是瞬间动作，但订单是那条被持久化、可查询、可追踪的记录。往后只要看到 Run，就按「一次查询工单就是一条 Run」来想。

#### 9.1.1 为什么需要?

- HTTP 会超时 ：网关/浏览器一般 30~60 秒就断开，Agent 遇到长时间任务还没跑完连接就死了；
- 结果会丢 ：用户刷新页面、切后台、断网，这次执行的结果就再也拿不回来了；
- 无法管理 ：不能取消、不能重试、出了错也不知道卡在哪一步；
- 后续功能没地基 ：SSE、断点恢复、人工审批（暂停后再继续）——这些都要求“执行过程独立于 HTTP 请求存在”，全靠`run_id` 串起来。



```mermaid
flowchart
		subgraph run [Run 模式:提交后台执行]
        E[浏览器] --> F[创建 Run 记录] --> G([立即返回 run_id])
        F --> H[持久化队列] --> I[Worker 领取执行] --> J[结果与事件库]
        E -.随时用 run_id 查询.-> J
    end
    subgraph sync [现在的模式: HTTP 内同步等待]
        A[浏览器] --> B[HTTP 请求阻塞] --> C[Agent 图执行] --> D[响应/结果]
    end
    
```

图里两个新面孔，各用一句话记住：

- **Worker**：另一个独立的 Python 进程，跟 FastAPI 不在一起。像餐厅的前台和后厨——前台（API）只管收单、给回执，做菜（跑 Agent）是后厨（Worker）的事。
- **持久化队列**：不用 Redis，到时候就用一张数据库表——状态是 `queued` 的行在表里排着队，谁排到了谁被执行。表在数据库里，数据库不丢，队列就不会丢单子。

#### 9.1.2 现在的同步接口是怎么跑的

一次「查询我的工单」的调用顺序:

```mermaid
sequenceDiagram
    autonumber
    participant C as 客户端
    participant F as FastAPI
    participant A as get_current_user
    participant G as LangGraph
    participant M as DeepSeek
    participant T as list_tickets_tool
    participant S as ticket_service
    participant D as PostgreSQL

    C->>F: POST /api/v1/agent/chat（Bearer Token + message）
    F->>D: get_db 新建会话
    F->>A: 解析依赖 current_user
    A->>D: SELECT users JOIN tenants
    D-->>A: 用户，含 tenant_id
    A-->>F: current_user
    F->>G: ainvoke（messages + context）
    G->>M: 第 1 次调用
    M-->>G: 决定调用 list_tickets_tool
    G->>T: 执行工具，runtime.context 是同一个会话
    T->>D: SELECT permissions（检查 ticket:read）
    T->>S: list_tickets（tenant_id、user_id）
    S->>D: SELECT roles、count、tickets
    S-->>T: 工单列表
    T-->>G: 工具结果
    G->>M: 第 2 次调用
    M-->>G: 最终回答
    G-->>F: result
    F-->>C: 200，response 和 task_status
    F->>D: 关闭会话，ROLLBACK
```

读图时注意三点：

- **身份的来源。** 第 3 到 6 步：`tenant_id` 和 `user_id` 是第 4 步从数据库查出来的，之后第 7 步放进 Context，第 12 步工具直接使用。请求体里只有 `message`，客户端传不进身份。
- **会话只有一个。** 第 2 步新建的会话，被第 4、11、13 步的查询共用，第 20 步关闭。
- **权限检查的位置。** 第 11 步在工具内部，不在路由上。`/agent/chat` 路由没有挂 `require_permission`，工具里检查的是 `ticket:read`。

数据库会话：整个请求从头到尾只用第 2 步那一个会话，中间没有任何提交——纯查询没什么好提交的，会话关掉时事务就以 `ROLLBACK` 收场。先把这个细节记在脑子里，等实现 Run 时你会看到必须主动 `COMMIT`，原因正是这里：Worker 是另一个进程、另一个会话，读不到没提交的行。

#### 9.1.3 改成 Run 之后，同一次查询长什么样

同样是「查询我的工单」，换成 Run 模式后是这样的。图里有些环节你现在还看不懂没关系（比如 `FOR UPDATE SKIP LOCKED` 是什么），之后会逐个拆开讲；现在只需要跟着数据走一遍，感受它和上面那张图的区别。

```mermaid
sequenceDiagram
    autonumber
    participant C as 客户端
    participant F as FastAPI
    participant DB as PostgreSQL
    participant W as Worker
    participant A as 工单 Agent
    participant T as list_tickets_tool

    C->>F: POST /api/v1/agent/runs（Bearer Token + message）
    F->>DB: INSERT agent_runs（status=queued）
    F->>DB: COMMIT
    F-->>C: 202，run_id + queued（请求到此结束）
    Note over C: 用户关掉页面，什么都不影响
    W->>DB: 领取最早的 queued（FOR UPDATE SKIP LOCKED）
    W->>DB: 改成 running，attempt+1，COMMIT
    W->>A: run_ticket_agent()
    A->>T: 模型决定调用 list_tickets_tool
    T->>DB: 按 tenant_id + user_id 查工单
    T-->>A: 工单列表
    A-->>W: 最终回答
    W->>DB: 写 result，改成 completed，COMMIT
    Note over C: 用户重开 Swagger
    C->>F: GET /api/v1/agent/runs/{run_id}
    F->>DB: SELECT 这一行
    F-->>C: 200，completed + result
```

对比两张图，最关键的区别在两处：

- **HTTP 请求在第 4 步就结束了。** API 只负责「把任务记下来、给你回执」，模型调用、工具执行全部发生在请求结束之后。所以关页面、断网、网关超时，都伤不到这次执行。
- **执行和查询被同一个编号串起来。** `run_id` 就是取餐号：提交时拿到，任何时候凭它查进度、取结果。前面「断开就全丢」的问题，到这里就不存在了。

后面就照着这张图一步步实现，每讲到一个环节都会回到这张图对号入座。

### 9.2 第一步：先把问题亲手弄坏一次，再想 Run 要存什么

先别碰数据库，也别想表怎么设计。我们先把「同步接口到底哪里不行」亲手复现出来——自己弄坏过的东西，比看十段解释记得牢。

API 起起来：

```bash
cd backend
uv run uvicorn app.main:app --reload
```

另开一个终端，登录拿 token，然后故意用一个 3 秒超时去调对话接口：

```bash
TOKEN=$(curl -sS -X POST http://127.0.0.1:8000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"你的用户名","password":"你的密码"}' \
  | python -c "import sys,json;print(json.load(sys.stdin)['access_token'])")

curl -sS -X POST http://127.0.0.1:8000/api/v1/agent/chat \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  --max-time 3 \
  -d '{"message":"查询我的工单"}'
```

curl 会超时报错：

```
curl: (28) Operation timed out after 3001 milliseconds with 0 bytes received
```

超时本身不稀奇，稀奇的是下一幕：切回 API 那个终端，日志还在往下滚——模型照样被调完了，工单照样查出来了。只是这一切的观众早就走了，答案生成出来，然后被丢进了虚空。

你去找这次执行的痕迹，会发现哪里都没有。数据库里没有，内存里也没有。它从头到尾都活在那个 HTTP 请求里，请求一断，它就死了。这才是真正的问题——跟「慢」没关系。就算模型快到一秒返回，用户关页面、断网、网关抽风，连接随时会断，结果随时会蒸发。

你那边要是没复现出来，多半是这两种：curl 秒回了？说明模型今天状态不错，换个复杂点的问题再折腾它。登录就挂？先检查账号密码——token 都没拿到，后面等着你的全是 401。

#### 9.2.1 三个招，否掉两个

碰上这种事，脑子里一般会蹦出三个方案。

第一个：把超时调大，客户端、网关、nginx 全改 300 秒。听着省事，但用户还是不能关页面、不能切后台，而且一条连接会占着 worker 几十秒不放，并发一上来全堵死。这是把问题往后推，不是解决。

第二个：服务端拿个字典存结果，前端拿 id 来轮询。听着像回事，但字典在进程内存里，`--reload` 一重启就没了。真要部署多个进程，提交的请求落在 A 进程，轮询打到 B 进程，照样查不到。想跨进程、想重启不丢，就得落到磁盘上。而「能落盘、能共享、能查询」的东西是什么？数据库。

所以第三个方案几乎是自动浮出来的：**把「这次执行」本身，变成数据库里的一行。** API 只负责把这行写进去，写完立刻返回；真正干活的事，交给另一个进程去做。这一行有了自己的 id，就再也不依赖那条 HTTP 连接了——以后取消、超时、重试，统统是对着这行记录操作，而不是对着某条连接。

这个「可以被独立引用的一次执行」，就叫 Run。

#### 9.2.2 这一格里该写什么？假装自己是 Worker

设计字段我用一个笨办法，但很好使：假设你就是那个 Worker，半夜从数据库里捞到这行记录，问自己——要把活干完，你需要知道什么？每问出一个问题，就多一个字段。

要执行的是什么事？用户那句原话，存下来 → `message`。

以谁的身份干活？租户和用户 → `tenant_id`、`user_id`。这里得停一下，因为有个坑：这两个身份只能取自登录态，绝不能信客户端传的。Worker 手里没有 JWT，它只认记录里写的身份；要是写入了请求体里伪造的身份，就是跨租户越权，多租户隔离从根上破掉。

怎么找到这一行？主键 → `id`，对外叫 `run_id`。

现在干到哪一步了？→ `status`。

这条是什么时候提交的？→ `created_at`。什么时候开始干、什么时候干完？→ `started_at`、`finished_at`。三个时间别合并：提交之后可能排队很久才被领走，用户关心的是「我什么时候问的」，而「Worker 什么时候开始干」是用来算耗时的——两个时间混着用，列表排序和耗时统计全乱。

干成了什么，或者为什么没干成？→ `result`、`error`。

数一下，10 个字段，「提交 → 执行 → 查结果」的最短路径已经齐了。

但先别急着收工，再问三个让人不舒服的问题。

Worker 干到一半进程被 kill 了，谁发现？没人。它连一句遗言都没来得及写。所以得有个「这次执行最晚几点必须结束」→ `deadline_at`。有了它，别的进程才有资格替它收尸。

用户重试之后，第 1 次的结果姗姗来迟，会不会盖掉第 2 次的结果？会。两条记录同一个 id、状态都是 running，光看 id 分不清谁是谁，更拦不住上一世的自己回来抢座位 → 得有个尝试编号 `attempt`。

用户网络抖了一下，同一个请求发了两遍，会不会建两条 Run？会 → 让客户端给请求贴个编号 `idempotency_key`，同一个编号不管发几遍，都只当一次办。跟奶茶店的取餐号一个道理：报同一个号，不给你做两杯。这类编号有个正式名字，叫幂等键。

还有个锦上添花的：这次执行如果建了工单，用户想直接跳过去看 → `ticket_id`，只在确定只碰了一张工单时才写。

汇总一下，14 个字段，每一个都对应一个具体问题：

| 字段 | 被哪个问题逼出来的 | 什么时候写 |
| --- | --- | --- |
| `id` | 怎么找到这一行 | 插入时由数据库生成 |
| `tenant_id` / `user_id` | 以谁的身份执行 | 提交时，取自 JWT |
| `message` | 要执行什么 | 提交时 |
| `status` | 走到哪一步了 | 提交 `queued`，领取 `running`，结束改终态 |
| `attempt` | 旧结果会不会覆盖新结果 | 领取时加一 |
| `idempotency_key` | 重复提交会不会建两条 | 提交时，客户端可选传 |
| `deadline_at` | 卡死了谁发现 | 领取时按超时配置算出来 |
| `result` / `error` | 干成了什么 / 为什么没成 | 结束时二选一 |
| `ticket_id` | 建的是哪张工单 | 成功时，唯一关联才写 |
| `created_at` / `started_at` / `finished_at` | 什么时候提交、开始、结束 | 三个阶段各写一次 |

那要不要先建 10 个字段的表，用到再补？真实项目里可以这么迭代，每阶段一份迁移，历史更清楚。但咱们现在三个追问的答案都已经想透了，一次定下来少一次来回，直接按 14 个写。字段背后的问题才是重点——面试官问「为什么要有 attempt」，你要能讲出「旧结果覆盖新结果」这个故事，而不是答「表里有这个字段」。

### 9.3 第二步：把这张表写成 SQLAlchemy Model

字段想清楚了，接下来把它翻译成 SQLAlchemy 听得懂的话。说白了就是写一个类：每个字段一个属性，类型靠标注推断，顺手把中文备注带上。只改一个文件：`backend/app/models/agent_run.py`。

写完怎么算成？不看「像不像」，跑一条命令能把 14 个列名打出来，就算数。

#### 9.3.1 先写 import 和状态枚举

```python
from datetime import datetime
from enum import StrEnum
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKeyConstraint,
    Index,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class AgentRunStatus(StrEnum):
    """业务任务的状态，由 API 和 Worker 共同使用。"""

    QUEUED = "queued"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"
```

一堆 import 看着唬人，其实各有各的用处，捡几个容易漏的说：

- `datetime` 和 `UUID` 不是给 SQLAlchemy 用的，是给**类型标注**用的。`Mapped[datetime]` 决定这一列是 `TIMESTAMP`，`Mapped[UUID]` 决定是 `UUID`——SQLAlchemy 2.0 就靠标注猜列类型，少了它们直接 `NameError`。
- `func` 用来调数据库函数生成 `now()`；`text` 写原样 SQL 片段，比如 `gen_random_uuid()`。区别就一条：`func.now()` 会被 SQLAlchemy 当函数处理，`text("now()")` 是原封不动塞给数据库的字符串。
- `ForeignKeyConstraint` 是复数形式，专门给**复合外键**用的；单列外键用 `ForeignKey`，这里用不上。
- `StrEnum` 是 Python 3.11 才有的，你要是在 3.10 上写，换成 `class AgentRunStatus(str, Enum)`，效果一样。

重点说枚举。为什么非要一个 `AgentRunStatus`，不能到处写 `"queued"` 字符串？你想想 `queued` 这个词会在多少个地方出现：API 写入、Worker 领取、超时扫描、测试断言……任何一处手滑拼成 `queue` 或者 `Queued`，程序不会报错，任务就永远躺在队列里没人领。枚举把这种拼写错误提前到了 import 阶段。

还有个更阴险的坑：必须用 `StrEnum`，不能用普通 `Enum`。普通 Enum 的成员是个对象，不是字符串——写进数据库会变成 `"AgentRunStatus.QUEUED"` 这种玩意，比较时 `run.status == "queued"` 永远是 False。它不吵不闹、不报个错，就静悄悄把你所有的状态判断全废掉，属于那种到你离职交接时才被人发现的类型。`StrEnum` 继承了 str，成员本身就是字符串：

```python
AgentRunStatus.QUEUED == "queued"    # True
str(AgentRunStatus.QUEUED)           # 'queued'
```

理解了这一点，后面看到 `run.status == AgentRunStatus.CANCELLED` 就不会觉得是魔法了。

#### 9.3.2 再写类和字段

```python
class AgentRun(Base):
    """一次后台任务对应的数据库记录，保存请求和最近一次执行结果。"""

    __tablename__ = "agent_runs"

    id: Mapped[UUID] = mapped_column(
        primary_key=True,
        server_default=text("gen_random_uuid()"),
        comment="Run 唯一 ID，对外返回为 run_id",
    )
    tenant_id: Mapped[UUID] = mapped_column(comment="任务所属租户 ID")
    user_id: Mapped[UUID] = mapped_column(comment="发起任务的用户 ID")
    message: Mapped[str] = mapped_column(
        String(5000), comment="提交给 Agent 的原始消息"
    )
    idempotency_key: Mapped[str | None] = mapped_column(
        String(128), comment="客户端提交的可选幂等键，用于识别同一用户的重复请求"
    )
    status: Mapped[str] = mapped_column(
        String(20),
        server_default="queued",
        comment="任务状态，可选值为 queued、running、completed、failed、cancelled",
    )
    attempt: Mapped[int] = mapped_column(
        server_default=text("0"), comment="执行尝试编号，首次排队为 0，每次领取加一"
    )
    ticket_id: Mapped[UUID | None] = mapped_column(
        comment="执行成功时确认的唯一关联工单 ID，无法确定时为空"
    )
    result: Mapped[str | None] = mapped_column(Text, comment="执行成功后的最终回答")
    error: Mapped[str | None] = mapped_column(Text, comment="本次尝试的失败原因")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), comment="首次提交任务的时间"
    )
    started_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), comment="本次执行尝试被 Worker 领取的时间"
    )
    finished_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), comment="本次执行完成、失败或任务取消的时间"
    )
    deadline_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), comment="本次执行尝试的截止时间，用于判定超时"
    )
```

代码本身不复杂，几个容易拍错脑袋的决定挨个说。

`__tablename__` 用复数 `agent_runs`，和项目里的 `tickets`、`users` 一个路数。`Base` 来自 `app/db/base.py`，所有模型都继承它——SQLAlchemy 才能把所有表收进同一个 `MetaData`，Alembic 正是靠这个知道「项目里有哪些表」。

`Mapped[UUID]` 不是随手写的。写成 `Mapped[str]` 也能跑，但列会变成 `VARCHAR`——存字符串形式的 UUID，比较慢、索引大、外键也不严谨。同理，`String(5000)` 也不是拍脑袋：接口层的 `AgentChatRequest.message` 限制了 `max_length=5000`，数据库列得装得下。凡是接口有长度限制的字段，数据库列至少对齐它，不然接口放行了、数据库报错了，锅都不知道甩给谁。

`result` 和 `error` 用 `Text` 不用 `String(n)`——Agent 的回答多长没人说得准，`VARCHAR(2000)` 迟早被一条长回答撑爆。它们的类型标注是 `str | None` 也不是随手写的：`str | None` 生成 `nullable=True`，`str` 生成 `NOT NULL`。刚提交的 Run 本来就没有结果，建成 `NOT NULL` 的话插入那一刻就失败了。凡是「以后才会有值」的字段，一律 `| None`。

`id` 用 `server_default=text("gen_random_uuid()")` 让 PostgreSQL 生成 UUID，而不是 Python 的 `uuid4()`。两种都能跑，区别是数据库生成时 `INSERT` 不带 id、值由数据库顺便返回——本项目后面入队用的是 `RETURNING` 一次拿回整行，正好配套。（这个函数需要 PostgreSQL 13+，咱们的 pgvector 镜像版本够。）

`status` 用 `String(20)` 加 CHECK，不用 PostgreSQL 原生 ENUM。原生 ENUM 加一个值要 `ALTER TYPE ... ADD VALUE`，事务里还不能回滚，迁移起来特别别扭；`VARCHAR + CHECK` 加值就是删约束、建约束，简单多了。类型安全弱一点，由 CHECK 补。

时间列全部 `DateTime(timezone=True)`，映射成带时区的时间戳。这个必须带——不然跨时区部署时 `deadline_at` 的比较能差出好几个小时，超时判定全乱。

#### 9.3.3 约束和索引：每个都挡一件具体的事

```python
    __table_args__ = (
        # 复合外键要求发起人确实属于记录里的租户。
        ForeignKeyConstraint(
            ["tenant_id", "user_id"],
            ["users.tenant_id", "users.id"],
            name="fk_agent_runs_user_tenant",
        ),
        # 状态只能是 queued、running、completed、failed、cancelled。
        CheckConstraint(
            "status IN ('queued', 'running', 'completed', 'failed', 'cancelled')",
            name="ck_agent_runs_status",
        ),
        # 同一租户下同一用户同一幂等键只能提交一次请求。
        UniqueConstraint(
            "tenant_id",
            "user_id",
            "idempotency_key",
            name="uq_agent_runs_idempotency_key",
        ),
        # 领取操作只扫描排队中的记录，已结束的 Run 不占这个索引。
        Index(
            "ix_agent_runs_queue",
            "created_at",
            "id",
            postgresql_where=text("status = 'queued'"),
        ),
        Index("ix_agent_runs_owner", "tenant_id", "user_id", "created_at", "id"),
        Index(
            "ix_agent_runs_deadline",
            "deadline_at",
            postgresql_where=text("status = 'running'"),
        ),
        {"comment": "Agent 后台任务表，保存请求、执行状态和最近一次执行结果"},
    )
```

三个约束加三个索引，每个都在挡一件具体的事。要是有人问你「这些约束能不能省」，就把「去掉会怎样」那一列念给他听：

| 对象 | 挡什么 | 去掉会怎样 |
| --- | --- | --- |
| `fk_agent_runs_user_tenant` | 挡住「A 租户的 Run 挂 B 租户的用户」 | 脏数据能写进去，多租户隔离从根上破 |
| `ck_agent_runs_status` | 挡住 `runing`、`done` 这类拼错的状态 | 状态写错不报错，Worker 永远捞不到 |
| `uq_agent_runs_idempotency_key` | 挡住同一用户用同一键提交两次 | 并发重复提交会建出两条 Run |
| `ix_agent_runs_queue` | 加速「找最早的 queued」 | 队列一长，领取 SQL 变全表扫 |
| `ix_agent_runs_owner` | 加速「查我自己的 Run 列表」 | 列表接口随数据量线性变慢 |
| `ix_agent_runs_deadline` | 加速「找过期的 running」 | 超时扫描每秒全表扫一次 |

两个带 `postgresql_where` 的是部分索引：只有满足条件的行才进索引。完成的 Run 会越积越多，但它们永远不需要再被领取，没资格占索引的体积——好比完赛的选手就该离场，别赖在候场名单上。这是 PostgreSQL 特有的，MySQL 没有。最后那个 `{"comment": ...}` 不是约束，是表备注，写给以后半夜查库的人看。

#### 9.3.4 注册进 metadata，然后自检

模型文件写完还差半步：打开 `backend/app/models/__init__.py`，import 区加一行，`__all__` 里加 `"AgentRun"`。别嫌这步多余——所有模型必须在这个文件集中导入，SQLAlchemy 的注册表才认识它们。漏了的话，表进不了 `Base.metadata`，Alembic 会认为「没有新表」，生成一份空迁移，你还以为成功了。

然后跑一条命令验货：

```bash
cd backend
uv run python -c "from app.models import AgentRun; print(list(AgentRun.__table__.columns.keys()))"
```

预期输出（14 列）：

```
['id', 'tenant_id', 'user_id', 'message', 'idempotency_key', 'status', 'attempt', 'ticket_id', 'result', 'error', 'created_at', 'started_at', 'finished_at', 'deadline_at']
```

抄的时候最容易错的四处，提前替你踩过了，落笔前对一眼：

| 写错的样子 | 会报什么 | 正确写法 |
| --- | --- | --- |
| `class AgentRunStatus(Enum)` | 不报错，但状态比较永远 False，日志打印成 `AgentRunStatus.QUEUED` | `class AgentRunStatus(StrEnum)` |
| `result: Mapped[str]` | 提交 Run 时 `NotNullViolation` | `result: Mapped[str \| None]` |
| 忘了在 `__init__.py` 导入 | autogenerate 生成空迁移，`No changes detected` | 加 `from app.models.agent_run import AgentRun` |
| `ForeignKeyConstraint(["tenant_id", "user_id"], ["users.id"])` | 建表时报列数不匹配 | 目标列必须是 `["users.tenant_id", "users.id"]` |

面试时可以这么讲这张表的设计：别背字段列表，按问题讲——「我假装自己是 Worker，问自己七个问题，每个问题逼出一个字段；再追问进程挂了谁发现、旧结果会不会覆盖新结果、重复提交怎么办，又逼出三个。所以每个字段背后都有一个真实场景。」这比背表有说服力得多。

### 9.4 第三步：让数据库真的长出这张表

模型写好了，但那只是代码里的「愿望」，数据库里还没有这张表。中间差的这一步叫迁移。先把 Alembic 是怎么回事说透，不然后面每条命令都是死记。

把它想成一个 **diff 工具**：一边是 `Base.metadata`——代码里描述的期望结构；另一边是数据库当前的真实结构，版本号记在 `alembic_version` 表里。它算出两边的差异，写成一份 Python 脚本。注意：**它只生成，不执行**。所以每次改完模型，都是同一套三连：生成 → 读一遍 → 应用。

#### 9.4.1 确认数据库活着，然后生成迁移

```bash
docker compose --env-file .env -f docker/docker-compose.yml up -d postgres
docker compose --env-file .env -f docker/docker-compose.yml ps postgres
```

`ps` 输出的 `State` 是 `running` 就行。如果 `.env` 里的 `DATABASE_URL` 指向别处（比如本机装的 PostgreSQL），这步跳过。

```bash
cd backend
uv run alembic revision --autogenerate -m "add agent runs"
```

预期输出最后一行：

```
Generating /path/to/backend/migrations/versions/xxxxxxxx_add_agent_runs.py ... done
```

要是输出 `No changes detected`，说明模型没被 metadata 收集到——十有八九是 `models/__init__.py` 里忘了导入 `AgentRun`，回去补上。

#### 9.4.2 生成的文件别急着用，先读一遍

Alembic 生成的是「它以为你要的」，不是你真正要的，所以这一步不能跳。

先交代个背景：这个项目里，这一步实际走了三份迁移，因为开发是迭代的——第一份建表，当时模型只写了 10 个核心字段；第二份是取消、重试、幂等功能进来后补的字段、约束和索引；第三份专门补中文备注。你按咱们「一次写全」的路子走，生成的是一份大迁移，最终表结构和仓库现在的一模一样。所以下面这张检查表不看迁移长短，只看「该有的有没有」：

| 检查项 | 应该看到 | 不对怎么办 |
| --- | --- | --- |
| 表名 | `op.create_table("agent_runs", ...)` | 手改 |
| 主键默认值 | `server_default=sa.text("gen_random_uuid()")` | 手改 |
| 状态默认值 | `server_default="queued"` | 手改 |
| 部分索引 | `postgresql_where=sa.text("status = 'queued'")` | Alembic 有时会丢，必须手补 |
| CHECK 取值 | 5 个状态值都在 | 手改 |
| 复合外键目标 | `["users.tenant_id", "users.id"]` | 手改 |

还有个你大概率会撞上的现象：**模型里明明写了 `comment=`，生成的迁移里却没有备注。** 不是你写错了，`comment` 的 autogenerate 支持依赖 Alembic 版本和配置，本项目当时就没带出来。遇到别手改建表迁移去加备注——新建一份只干「加备注」这一件事的迁移，让建表迁移保持单一职责。怎么做看下一小节。

再啰嗦一个不成文的规矩：`upgrade()` 和 `downgrade()` 必须对称——建了表就要删表，建了索引就要删索引。不对称的迁移平时相安无事，等真要回滚的时候——往往就是深夜出事故的时候——才炸。

#### 9.4.3 单独写一份备注迁移

新建 `backend/migrations/versions/d3f5eac7b921_add_agent_run_comments.py`——版本号以你手上的为准，`down_revision` 指向你的上一份迁移：

```python
"""给 Agent Run 表和字段添加数据库备注。"""

from alembic import op

revision = "d3f5eac7b921"
down_revision = "eb71d7e4a8c2"  # 改成你的上一份迁移的 revision
branch_labels = None
depends_on = None

TABLE_COMMENT = "Agent 后台任务表，保存请求、执行状态和最近一次执行结果"
COLUMN_COMMENTS = {
    "id": "Run 唯一 ID，对外返回为 run_id",
    "tenant_id": "任务所属租户 ID",
    "user_id": "发起任务的用户 ID",
    "message": "提交给 Agent 的原始消息",
    "idempotency_key": "客户端提交的可选幂等键，用于识别同一用户的重复请求",
    "status": "任务状态，可选值为 queued、running、completed、failed、cancelled",
    "attempt": "执行尝试编号，首次排队为 0，每次领取加一",
    "ticket_id": "执行成功时确认的唯一关联工单 ID，无法确定时为空",
    "result": "执行成功后的最终回答",
    "error": "本次尝试的失败原因",
    "created_at": "首次提交任务的时间",
    "started_at": "本次执行尝试被 Worker 领取的时间",
    "finished_at": "本次执行完成、失败或任务取消的时间",
    "deadline_at": "本次执行尝试的截止时间，用于判定超时",
}


def upgrade() -> None:
    """为已存在的表和列写入 PostgreSQL 备注。"""

    op.create_table_comment("agent_runs", TABLE_COMMENT)
    for column, description in COLUMN_COMMENTS.items():
        op.alter_column("agent_runs", column, comment=description)


def downgrade() -> None:
    """移除本次迁移写入的表和列备注。"""

    op.drop_table_comment("agent_runs", existing_comment=TABLE_COMMENT)
    for column, description in COLUMN_COMMENTS.items():
        op.alter_column(
            "agent_runs", column, existing_comment=description, comment=None
        )
```

写这份迁移有两个细节容易翻车：一是 `downgrade` 要把备注清干净，`drop_table_comment` 得带上 `existing_comment`，否则 autogenerate 对比时会算出差异；二是备注内容和 Model 里的 `comment=` 必须一字不差——差一个字，`alembic check` 就会一直认为还有变更没应用。

#### 9.4.4 应用迁移，再用两个命令确认对齐

```bash
uv run alembic upgrade head
uv run alembic current
uv run alembic check
```

`upgrade head` 预期输出（箭头左边是旧版本，右边是新版本）：

```
INFO  [alembic.runtime.migration] Running upgrade 4375fbe4c10a -> 6289d611c30e, add agent runs
```

要是看到 `Running upgrade  -> xxx`（左边是空的），说明数据库里压根没有版本记录，Alembic 把它当空库了——八成连错库了。

`current` 预期输出 `xxx (head)`，`head` 表示你已经在最新版本。

`check` 预期输出 `No new upgrade operations detected.`。要是报 `New upgrade operations detected`，看差异是什么：全是 comment，说明备注迁移没应用、或者内容和 Model 的 `comment=` 不一致；出现别的（列、约束），就是真的没对齐，回去逐项核对。

#### 9.4.5 用 psql 亲眼看表和备注

check 通过也别全信，备注这种东西，眼见才为实：

```bash
docker exec -it <postgres容器名> psql -U <用户名> -d <数据库名> -c '\d+ agent_runs'
```

预期看到的东西大概长这样：

```
                                                                              Table "public.agent_runs"
     Column      |            Type             | Nullable |        Default         | Storage  | Description
-----------------+------------------------------+----------+------------------------+----------+---------------------------------------------
 id              | uuid                         | not null | gen_random_uuid()      | plain    | Run 唯一 ID，对外返回为 run_id
 tenant_id       | uuid                         | not null |                        | plain    | 任务所属租户 ID
 user_id         | uuid                         | not null |                        | plain    | 发起任务的用户 ID
 message         | character varying(5000)      | not null |                        | extended | 提交给 Agent 的原始消息
 idempotency_key | character varying(128)       |          |                        | extended | 客户端提交的可选幂等键，用于识别同一用户的重复请求
 status          | character varying(20)        | not null | 'queued'::character... | extended | 任务状态，可选值为 queued、running、completed、failed、cancelled
 attempt         | integer                      | not null | 0                      | plain    | 执行尝试编号，首次排队为 0，每次领取加一
 ...
Check constraints:
    "ck_agent_runs_status" CHECK (status IN ('queued', 'running', 'completed', 'failed', 'cancelled'))
```

重点对三个地方：`Default` 列里 `id` 是 `gen_random_uuid()`、`status` 是 `queued`、`attempt` 是 `0`；`Nullable` 列里 `result`、`error`、`started_at` 这些「以后才有值」的字段必须可空；`Check constraints` 里 5 个状态值一个不少。**Description 列要是空的，说明备注根本没进库**——`alembic check` 通过也白搭，就用这步兜底。

排查速查表：

| 现象 | 多半是 |
| --- | --- |
| `No changes detected` | `models/__init__.py` 没导入 `AgentRun` |
| upgrade 报外键错误 | 复合外键目标列写错，或 `users` 表还没建（迁移顺序不对） |
| `check` 一直报差异 | 备注迁移和 Model 的 `comment=` 不一致 |
| `\d+` 里没有 Description | 备注迁移没应用，或者根本没写 |

面试时可以这么讲：「表结构全走 Alembic 管理，模型里写 `comment`，数据库里用 `\d+` 能查到中文备注。生成的迁移我会人工读一遍再应用，部分索引这种 Alembic 容易丢的东西会手工补。」最后这句能体现你踩过坑。

### 9.5 第四步：从创建接口开始——把消息存成一条 Run

表有了，现在写第一个接口。它要干的事跟旧的 `/agent/chat` 完全不同：不再执行 Agent，只负责「把任务记下来，给你回执」。改两个文件：`backend/app/api/v1/agent.py` 加路由，`backend/app/services/agent_run_service.py` 加业务函数。按项目的老规矩，业务逻辑放 service，路由只管收参数、调函数、拼响应。

#### 9.5.1 路由：202 而不是 200

```python
runs_router = APIRouter(
    prefix="/runs",
    dependencies=[Depends(require_permission(agent_run_service.RUN_PERMISSION))],
)


@runs_router.post(
    "",
    response_model=AgentRunAccepted,
    status_code=status.HTTP_202_ACCEPTED,
)
async def create_agent_run(
    data: AgentChatRequest,
    db: DBSession,
    current_user: CurrentUser,
    idempotency_key: Annotated[
        str | None, Header(min_length=1, max_length=128, pattern=r"^[!-~]+$")
    ] = None,
):
    """保存后台任务并返回 202、Run ID 和当前状态。

    Worker 负责领取并执行。客户端可以用拿到的 ID 查询后续结果。
    """

    try:
        run = await agent_run_service.enqueue_run(
            db, current_user.tenant_id, current_user.id, data.message, idempotency_key
        )
    except agent_run_service.RunConflict as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail=str(exc)
        ) from exc
    return AgentRunAccepted(run_id=run.id, status=run.status)
```

这段路由没什么花样，但有一处是故意挑的：返回 `202 Accepted` 而不是 200。200 是「菜上齐了」，202 是「单子收到了，菜还在锅里」。一字之差，客户端拿到响应后该干什么完全不同。

再看权限：`runs_router` 是个独立子路由，`require_permission` 挂在子路由上——这个子路由下的所有接口（提交、查询、取消、重试）统一要求 `ticket:read`，一处声明全覆盖。

还有 `idempotency_key` 这个 Header 参数，现在先混个脸熟：客户端可以传一个键进来防重复提交，不传也行。里面的门道到讲幂等那一步再拆开。

#### 9.5.2 Service：入队就是一次 INSERT 加一次提交

```python
RUN_PERMISSION = "ticket:read"


class RunConflict(ValueError):
    """Run 当前状态或提交参数与操作冲突。"""


async def enqueue_run(
    db: AsyncSession,
    tenant_id: UUID,
    user_id: UUID,
    message: str,
    idempotency_key: str | None,
) -> AgentRun:
    """把消息保存为待执行的 Run，提交事务后返回记录。

    同一发起人用相同幂等键重发相同消息时返回原记录。
    如果这个键对应另一条消息，则抛出 RunConflict，由 API 返回 409。
    """

    statement = insert(AgentRun).values(
        tenant_id=tenant_id,
        user_id=user_id,
        message=message,
        idempotency_key=idempotency_key,
    )
    if idempotency_key is not None:
        # 用数据库唯一约束处理并发提交。两个请求同时插入时，也只会创建一条 Run。
        statement = statement.on_conflict_do_nothing(
            constraint="uq_agent_runs_idempotency_key"
        )

    # .returning(AgentRun) 让数据库在插入成功后，顺便把整条新记录返回来。
    run = await db.scalar(statement.returning(AgentRun))
    if run is None:
        run = (
            await db.scalars(
                select(AgentRun).where(
                    AgentRun.tenant_id == tenant_id,
                    AgentRun.user_id == user_id,
                    AgentRun.idempotency_key == idempotency_key,
                )
            )
        ).one()
        if run.message != message:
            raise RunConflict("该幂等键已用于另一条消息。")

    # 提交后，Worker 才能用自己的数据库会话读到新 Run。
    await db.commit()
    return run
```

这里冒出了本章第一个新概念：**事务**。数据库把一组 SQL 打包成一个整体，要么全部生效（提交，`COMMIT`），要么全部当作没发生（回滚，`ROLLBACK`）。就像转账，扣款和入账必须一起成功，不能只成功一半——钱扣了、对方没到账，这种账银行是不认的。

现在看这个函数的灵魂，在最后那行 `await db.commit()`。为什么必须提交？回想同步模式：纯查询不提交，会话关掉时回滚，无所谓。但这里不行——Worker 是另一个进程、另一个会话，**读不到没提交的行**。不提交，这一行只活在当前连接的事务里，Worker 永远看不见它，任务就永远没人领。这是 Run 模式和同步模式的第一个本质区别。

中间那段幂等键逻辑（`on_conflict_do_nothing`、回查、409）先跳过，讲幂等那一步再回来。

`RETURNING` 是 PostgreSQL 送的便利：INSERT 的时候把刚插进去的行原样递回来，省一次额外的 SELECT。注意拿回来的 `run.id` 已经是数据库生成的 UUID 了。

#### 9.5.3 试试看

启动 API，在 Swagger 里登录、Authorize，然后调 `POST /api/v1/agent/runs`，请求体 `{"message": "查询我的工单"}`。预期：

```json
{
  "run_id": "0d1f3a2b-...",
  "status": "queued"
}
```

HTTP 状态码是 **202**。这时候去数据库看一眼，这行已经在表里了：

```bash
docker exec -it <postgres容器名> psql -U <用户名> -d <数据库名> \
  -c "SELECT id, status, attempt, message FROM agent_runs ORDER BY created_at DESC LIMIT 1;"
```

预期能看到一行 `queued`、`attempt=0`。

这一步最有意思的地方在于：提交完，什么都不会发生。那条记录安安静静躺在表里，没有任何东西去执行它——Worker 还没写呢，布告栏贴了告示，保洁班组还没成立。完全正常，它就是下一步的事。

#### 9.5.4 出错排查

| 现象 | 多半是 |
| --- | --- |
| 403 | 账号没有 `ticket:read` 权限，权限挂在 `runs_router` 上统一检查 |
| 422 | 请求体没写 `message`，或消息为空、超过 5000 字 |
| 返回 202 但表里没这行 | 连错库了，API 的 `DATABASE_URL` 和你查的库不是同一个 |
| 500 报外键错误 | users 表数据有问题，`tenant_id` 和 `user_id` 组合在 users 里不存在 |

面试时可以这么讲：「提交接口只做一次数据库写入就返回 202，执行完全交给后台 Worker。这里的关键决定是把 `status=queued` 的行直接当队列，提交任务只需要一次事务——不用 Redis，就没有『数据库写成功了、队列消息没发出去』的双写问题。」

### 9.6 第五步：详情和列表接口——给用户一个取回结果的窗口

任务存进去了，编号也发出去了，接下来得让用户能拿着编号回来：查进度、查结果；记不住编号的，还能从列表里翻自己的历史。还是 service 和 API 两个文件。

#### 9.6.1 Service：一个共用范围查询，加两个读函数

```python
def _owned_runs(tenant_id: UUID, user_id: UUID):
    """构造按租户和发起人限定范围的查询，供用户侧的读取和更新复用。"""

    return select(AgentRun).where(
        AgentRun.tenant_id == tenant_id, AgentRun.user_id == user_id
    )


async def get_run(
    db: AsyncSession, tenant_id: UUID, user_id: UUID, run_id: UUID
) -> AgentRun | None:
    """按编号查找本人发起的 Run。查询范围内没有这条记录时返回 None。"""

    return await db.scalar(_owned_runs(tenant_id, user_id).where(AgentRun.id == run_id))


async def list_runs(
    db: AsyncSession, tenant_id: UUID, user_id: UUID, page: int, page_size: int
) -> list[AgentRun]:
    """按创建时间倒序分页列出本人发起的 Run，页码从 1 开始。"""

    runs = await db.scalars(
        _owned_runs(tenant_id, user_id)
        .order_by(AgentRun.created_at.desc(), AgentRun.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    return list(runs)
```

`_owned_runs` 把「租户 + 发起人」这个范围单独提出来。它不是只给这次用的——后面的取消、重试也要在同样的范围内操作，一处写好，处处复用。多租户系统的范围控制就该长这样：范围是一个函数，谁用谁拼，不手写 WHERE。

`get_run` 就是在范围上再加一个 id 条件。`list_runs` 按 `created_at` 倒序——用户最关心的就是「我刚提交的那条怎么样了」，最新的排最前；排序里带上 `id` 兜底，同一秒提交的两条也有稳定顺序。

#### 9.6.2 API 和响应模型

```python
def _require_run(run: AgentRun | None) -> AgentRun:
    """将服务层在当前用户范围内查不到记录的结果转换为 HTTP 404。"""

    if run is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Run 不存在")
    return run


@runs_router.get("/{run_id}", response_model=AgentRunResponse)
async def get_agent_run(run_id: UUID, db: DBSession, current_user: CurrentUser):
    """按 Run ID 查询本人提交的任务，包括执行状态、结果和错误。"""

    run = await agent_run_service.get_run(
        db, current_user.tenant_id, current_user.id, run_id
    )
    return _require_run(run)


@runs_router.get("", response_model=list[AgentRunSummary])
async def list_agent_runs(
    db: DBSession,
    current_user: CurrentUser,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
):
    """分页查询当前用户的 Run 摘要，按创建时间倒序返回。"""

    return await agent_run_service.list_runs(
        db, current_user.tenant_id, current_user.id, page, page_size
    )
```

响应模型 `AgentRunSummary` 和 `AgentRunResponse` 在 `backend/app/schemas/agents.py` 里：

```python
class AgentRunSummary(AgentRunAccepted):
    """列表每一项的请求、状态和时间信息。"""

    model_config = ConfigDict(from_attributes=True)

    # ORM 主键叫 id，对外统一返回 run_id。
    run_id: UUID = Field(validation_alias="id")
    message: str
    attempt: int


class AgentRunResponse(AgentRunSummary):
    """详情在列表摘要的基础上返回结果、错误和关联工单。"""

    ticket_id: UUID | None
    result: str | None
    error: str | None
```

`_require_run` 那个 404 有讲究：为什么是 404 而不是 403？因为查询条件是三件事同时匹配——租户、发起人、编号。别人查不到，只能说明「这条 Run 不存在于你的世界里」；要是回 403，等于告诉对方「这条 Run 存在，只是不归你」，反而泄了底。多租户系统里越权访问一律表现成 404——查无此人，别问——工单详情接口也是这个规矩。

`AgentRunSummary` 里那个 `validation_alias="id"` 是个小机关：ORM 对象的主键叫 `id`，但对外统一叫 `run_id`，和提交接口的返回保持一致。Pydantic 用别名把 `id` 读进来，再以 `run_id` 序列化出去——进的是小名，出的是大名。

#### 9.6.3 试试看

用刚才的 `run_id` 调 `GET /api/v1/agent/runs/{run_id}`，预期：

```json
{
  "run_id": "0d1f3a2b-...",
  "status": "queued",
  "attempt": 0,
  "message": "查询我的工单",
  "ticket_id": null,
  "result": null,
  "error": null
}
```

再调 `GET /api/v1/agent/runs?page=1&page_size=10`，刚才那条应该排在列表第一位。

顺手做两个实验：换个同租户的其他账号查同一个 `run_id`，预期 404；换个别的租户的账号，还是 404。隔离就是这么验出来的。

#### 9.6.4 出错排查

| 现象 | 多半是 |
| --- | --- |
| 明明存在却 404 | 查询用的账号不是提交时的账号（或租户不同），本来就该 404 |
| 422 | `page` 或 `page_size` 超出范围（页码从 1 开始，page_size 最大 100） |
| 列表顺序不对 | 排序字段用错了，确认是 `created_at` 倒序而不是 `started_at` |

面试时可以这么讲：「Run 的读接口把租户、发起人、编号三个条件同时放进 WHERE，别人查不到就返回 404 而不是 403——不泄露资源是否存在。这条规则和工单详情是一致的，整套系统里越权访问的表现是统一的。」

### 9.7 第六步：Worker 领取和执行——让另一个进程把活干完

任务能存了，但会永远停在 `queued`。现在写那个真正干活的程序：新建 `backend/app/workers/agent_runs.py`。

先认识一下 Worker：一个普通的 Python 进程，跟 FastAPI 不在一起，不监听任何端口。它一辈子只干一件事——每隔一秒看一眼数据库里有没有 `queued` 的行，有就领一条、执行、写回结果。前面说的前台和后厨，现在要把后厨开起来了。

还差一个词：**行锁**。`SELECT ... FOR UPDATE` 会给查到的行加锁，别的事务想改这一行就得等，直到锁它的事务提交或回滚。领取任务全靠它。

#### 9.7.1 领取：一条 SQL 的事

service 层新增领取函数：

```python
async def claim_next_run(db: AsyncSession, timeout_seconds: int) -> AgentRun | None:
    """领取最早的一条可用 Run，记录开始时间、截止时间和尝试编号。

    没有可领取的任务时返回 None。调用方提交领取事务后再执行 Agent。
    """

    queued_run = (
        select(AgentRun.id)
        .where(AgentRun.status == AgentRunStatus.QUEUED)
        .order_by(AgentRun.created_at, AgentRun.id)
        .limit(1)
        # 遇到另一个 Worker 正在领取的行就跳过，继续找下一条待执行任务。
        .with_for_update(skip_locked=True)
        .scalar_subquery()
    )
    return await db.scalar(
        update(AgentRun)
        .where(AgentRun.id == queued_run)
        .values(
            status=AgentRunStatus.RUNNING,
            attempt=AgentRun.attempt + 1,
            started_at=func.clock_timestamp(),
            deadline_at=func.clock_timestamp() + timedelta(seconds=timeout_seconds),
        )
        .returning(AgentRun)
    )
```

Worker 的主循环：

```python
async def serve() -> None:
    """初始化 Agent 图，循环扫描超时记录并领取新任务，每次执行一条。"""

    graph = build_ticket_agent_graph(create_ticket_agent_model())
    timeout_seconds = settings.AGENT_RUN_TIMEOUT_SECONDS
    logger.info("Agent Run Worker started")
    try:
        while True:
            try:
                async with AsyncSessionLocal.begin() as db:
                    await agent_run_service.expire_runs(db)
                    run = await agent_run_service.claim_next_run(db, timeout_seconds)
                # 退出 begin 块时已提交领取事务，执行模型期间无需持有领取时的行锁。
                if run is not None:
                    logger.info("Agent Run %s attempt %s running", run.id, run.attempt)
                    await execute_run(graph, run, timeout_seconds)
                    continue
            except SQLAlchemyError:
                logger.exception("Agent Run Worker database operation failed")
            await asyncio.sleep(POLL_INTERVAL)
    finally:
        await engine.dispose()
```

#### 9.7.2 这段领取代码的三个关键点

第一，**一条 SQL 完成领取**。子查询按「状态是 queued、最早优先」挑一个候选 id，`with_for_update(skip_locked=True)` 给它加行锁——`skip_locked` 的意思是：这个 id 要是被别的 Worker 锁住了，跳过它找下一条。外层的 `UPDATE ... RETURNING` 把记录改成 `running`、`attempt` 加一、写上开始和截止时间，再把改完的整行吐回来。「查 + 锁 + 改 + 取回」一气呵成，两个 Worker 同时跑也领不到同一条：谁先锁住谁拿到，另一个自动跳过。这就是「多个 Worker 不会抢同一条 Run」的全部秘密——没有分布式锁，没有 Redis，就一条 SQL。

第二，**领取的事务必须马上提交**。注意 `serve()` 里用的是 `AsyncSessionLocal.begin()`——退出这个 `async with` 块，事务自动提交，行锁释放。为什么这么急？拿着行锁去调模型（几秒钟），其他 Worker 全部排队等锁，吞吐量直接掉到 1；数据库连接也被长期占着，很快耗尽。所以「领取」是个毫秒级的短事务，提交之后，其他 Worker 靠 `status='queued'` 的过滤条件避开这条已领取的记录。这里有个特别容易混的点：**锁只保证同一时刻只有一个人能改这一行，不保证别人看不见它**——避让靠的是 status 过滤，不是锁。

第三，**Worker 用自己的会话**。`AsyncSessionLocal` 是 Worker 进程自己建的连接工厂，跟 API 请求里 `get_db` 的会话毫无关系。它们连的是同一个数据库，但彼此看不见未提交的改动——这正是领取要提交、结果也要提交的原因。

#### 9.7.3 执行：先重新查一遍身份，再干活

```python
async def _execute_attempt(graph, run: AgentRun) -> str | None:
    """用独立数据库会话执行一次已领取的任务，成功时提交工单与结果。

    返回字符串表示需要由外层记录的业务或 Agent 错误。返回 None 表示
    本次结果已提交，或这次尝试已失去写回资格。
    """

    async with AsyncSessionLocal() as db:
        # 账号或权限可能在等待期间发生变化，领取后按数据库里的最新配置检查。
        user = await get_active_user(db, run.user_id, run.tenant_id)
        if user is None:
            return "发起人或所属租户已停用。"
        permissions = await get_user_permissions(db, run.user_id, run.tenant_id)
        if agent_run_service.RUN_PERMISSION not in permissions:
            return "发起人无权执行 Agent Run。"

        # 工单工具先把写入留在本事务，等 Agent 执行结束后统一提交。
        context = TicketAgentContext(
            db=db,
            tenant_id=run.tenant_id,
            user_id=run.user_id,
            commit_ticket_writes=False,
        )
        state = await run_ticket_agent(graph, run.message, context, run_id=run.id)
        if state["task_status"] != "completed":
            return state["error"] or "Agent 执行失败。"

        ticket_id = (
            next(iter(context.ticket_ids)) if len(context.ticket_ids) == 1 else None
        )
        completed = await agent_run_service.complete_run(
            db,
            run,
            result=extract_agent_response(state["messages"]),
            ticket_id=ticket_id,
        )
        if completed:
            # 工单和成功状态一起生效。状态更新失败时，退出会话会回滚未提交的工单。
            await db.commit()
            logger.info("Agent Run %s attempt %s completed", run.id, run.attempt)
        return None
```

执行前为什么要重新查用户和权限？从提交到 Worker 真正开跑，中间可能隔几秒到几分钟，这期间用户可能被停用、权限可能被收回。领取时存的身份只是个快照，干活必须以数据库里的最新配置为准——不查这一遍，就存在「权限被收回了，Worker 还拿着旧身份查完工单」的越权窗口。

`commit_ticket_writes=False` 和最后的 `db.commit()` 现在只要记住一个结论：**Agent 过程中的工单写入不会立刻提交，它们和 Run 的成功状态打包在同一个事务里一起提交。** 为什么必须这样，讲工单写入那一步完整展开。

#### 9.7.4 外层：一边执行一边盯

```python
async def execute_run(graph, run: AgentRun, timeout_seconds: int) -> None:
    """执行并监控一次尝试，负责响应取消、限制执行时间和记录失败。"""

    task = asyncio.create_task(_execute_attempt(graph, run))
    try:
        async with asyncio.timeout(timeout_seconds):
            while not task.done():
                done, _ = await asyncio.wait({task}, timeout=POLL_INTERVAL)
                if not done:
                    # 监控用自己的会话，执行中的 Agent 可以继续使用原来的会话。
                    async with AsyncSessionLocal() as db:
                        if not await agent_run_service.is_running(db, run):
                            return
            error = task.result()
    except TimeoutError:
        error = agent_run_service.TIMEOUT_ERROR
    except Exception:
        logger.exception("Agent Run %s attempt %s failed", run.id, run.attempt)
        error = "Agent 执行失败，请查看服务日志。"
    finally:
        if not task.done():
            task.cancel()
        # 等执行协程退出并释放会话后，再用单独的事务记录失败。
        await asyncio.gather(task, return_exceptions=True)

    if error is not None:
        async with AsyncSessionLocal.begin() as db:
            failed = await agent_run_service.fail_run(db, run, error)
        if failed:
            logger.info("Agent Run %s attempt %s failed", run.id, run.attempt)
```

这段代码一次干三件事，后面取消、超时两步都会用到，这里先认清骨架：

1. **执行**：`_execute_attempt` 被包成协程任务跑。
2. **监控**：每秒用另一个短会话问一次数据库「这次尝试还在吗」——用户要是取消了，状态就不是 `running` 了，Worker 就停手。为什么不能看内存里的变量？因为取消是 API 进程改的数据库，Worker 只有读库才能知道。
3. **收尾**：超时、异常、取消，最后都落到写 `failed` 或者直接 return。

执行和监控为什么是两个会话？一个会话底层对应一条数据库连接，一条连接同一时刻只能跑一条 SQL——执行中的 Agent 正占着执行会话，监控只能另开一个窗口。

#### 9.7.5 启动 Worker，试试看

新开一个终端：

```bash
cd backend
uv run python -m app.workers.agent_runs
```

预期日志：

```
2026-12-01 18:56:27,101 INFO Agent Run Worker started
2026-12-01 18:56:27,482 INFO Agent Run <run_id> attempt 1 running
2026-12-01 18:56:29,780 INFO Agent Run <run_id> attempt 1 completed
```

再回 Swagger 调 `GET /api/v1/agent/runs/{run_id}`，预期 `status=completed`、`attempt=1`、`result` 里是 Agent 的回答。**注意 `attempt` 从 0 变成了 1**：它记录的是「被领取了几次」，首次领取就是第 1 次。

#### 9.7.6 出错排查

| 现象 | 多半是 |
| --- | --- |
| Run 一直 `queued`，Worker 也不报错 | Worker 和 API 连的不是同一个数据库；或 Worker 启动时 `.env` 没加载（命令必须从 `backend` 目录跑，代码里会 `load_dotenv()`） |
| Worker 报 `SQLAlchemyError` 并打堆栈 | 数据库连接配置问题，看异常详情 |
| `attempt 1 running` 之后卡住不动 | 模型调用没有返回，检查 `DEEPSEEK_API_KEY` 和网络；超过 `AGENT_RUN_TIMEOUT_SECONDS` 后会转 `failed` |
| 重复打印 `running` 但没有 `completed` | 看有没有异常堆栈，`logger.exception` 会打出完整原因 |

面试时可以这么讲：「任务队列我们直接用 PostgreSQL 表实现，Worker 用 `UPDATE ... WHERE id = (SELECT ... FOR UPDATE SKIP LOCKED) RETURNING` 一条 SQL 领取，天然支持多 Worker 并发不重复领取。领取是毫秒级的短事务，先提交再调模型，避免长事务持锁。」——`FOR UPDATE SKIP LOCKED` 这几个词一出来，面试官就知道你真的写过。

### 9.8 第七步：验收走一遍——提交、关页面、查回结果

写到这里，三块都齐了：API 能提交、能查询，Worker 能执行。这一步不写新代码，就干一件事——把最开始那张 Run 模式的时序图从头到尾走一遍，看看是不是真能跑。

#### 9.8.1 全流程走一遍

1. **API 起来，Worker 停着。** 从 `backend` 目录运行 `uv run uvicorn app.main:app --reload`。
2. **登录，准备预期结果。** Swagger 里登录，把 `access_token` 填进 **Authorize**。调 `GET /api/v1/tickets`，记下一张这个账号能看到的工单标题——待会儿要验证 Agent 的回答里有没有它。
3. **提交，确认排队。** 调 `POST /api/v1/agent/runs`，请求体 `{"message": "查询我的工单"}`。预期 HTTP 202、`status=queued`。**保存返回的 `run_id`**，顺手再调一次详情，确认 `attempt=0`、`started_at=null`、`result=null`。
4. **关掉 Swagger 标签页。** 这一步最有仪式感——放在以前，关掉页面结果就没了；现在随便关，执行已经不在 HTTP 请求里了。
5. **启动 Worker。** 另一个终端 `uv run python -m app.workers.agent_runs`。预期日志先 `attempt 1 running`，过几秒 `attempt 1 completed`。
6. **重开 Swagger，取回结果。** 重新登录授权，调 `GET /api/v1/agent/runs/{run_id}`。预期 HTTP 200、`status=completed`、`attempt=1`、`error=null`，`result` 里能找到第 2 步记下的工单标题。

数据库层面再兜底看一眼：

```bash
docker exec -it <postgres容器名> psql -U <用户名> -d <数据库名> \
  -c "SELECT id, status, attempt, result, started_at, finished_at FROM agent_runs WHERE id = '<run_id>';"
```

预期 `status=completed`、`finished_at` 比 `started_at` 晚几秒。要是开了 LangSmith，用这个业务 `run_id` 搜 Trace，应该能看到一次 LangGraph 调用，里面有模型请求和 `list_tickets_tool`。

#### 9.8.2 一份真实实测记录

下面是当时全流程实测的记录，用的测试租户和标题含「路由器指示灯异常」的工单，贴出来给你对照：

| 观测点 | 实测结果 |
| --- | --- |
| 18:56:19 | Swagger 收到 `202 queued`，保存 Run ID 后关闭标签页 |
| 18:56:27 至 18:56:29 | Worker 先记 `running`，调用模型和工单工具，再记 `completed`，从领取到完成约 2.3 秒 |
| 重开 Swagger | 同一 ID 返回 `200 completed`，`attempt=1`，`error=null`，回答包含预置工单标题 |
| LangSmith | 用业务 Run ID 找到包含 `list_tickets_tool` 的 LangGraph Trace |
| 后端回归 | `uv run pytest -q` 全量通过，共 67 项 |

`failed` 分支也要验一次：把 `DEEPSEEK_API_KEY` 改成无效值重启 Worker，再提交一条 Run。预期 Worker 日志打异常堆栈，Run 变成 `failed`，详情接口里 `error` 有内容——验完记得把 key 改回来。

#### 9.8.3 出错排查

| 现象 | 多半是 |
| --- | --- |
| 一直停在 `queued` | Worker 没启动，或 API 和 Worker 连的不是同一个数据库 |
| 显示 `failed` | 打开详情看 `error` 原文，对照 Worker 日志的异常堆栈 |
| `completed` 但 `result` 里没有预期工单 | 先用同一账号直接调工单接口确认工单真的存在，再核对 Agent 回答里到底说了什么 |

面试时可以这么讲：「我们做过一次标志性验收：提交之后直接关掉浏览器页面，Worker 照样把任务执行完，重开页面用同一个 run_id 查回完整结果。这个场景最能说明『执行的生命周期和 HTTP 请求解绑了』。」

### 9.9 第八步：取消——排队中的直接拒收，执行中的靠轮询停手

用户提交完发现消息写错了，想撤回，怎么办？取消得分两种情况想：**还在排队**——直接改成 `cancelled` 就行，Worker 只领 `queued`，这条自然没人碰；**正在执行**——Worker 正在调模型，API 隔着进程根本打断不了它，只能在数据库这块两进程共享的白板上写个 `cancelled`，等 Worker 下一次抬头看板时自己停手。

取消引入了新状态 `cancelled`，两处要同步：模型枚举加 `CANCELLED = "cancelled"`，数据库的 CHECK 约束扩成 5 个值。改动落在 `agent_run_service.py`、`agent.py`，外加一份迁移（如果你当时没一次写全枚举的话）。

#### 9.9.1 关键代码

```python
async def cancel_run(
    db: AsyncSession, tenant_id: UUID, user_id: UUID, run_id: UUID
) -> AgentRun | None:
    """取消排队中或执行中的 Run，重复取消时返回已有记录。

    返回 None 表示当前用户查不到这条 Run。已完成或失败时抛出 RunConflict。
    """

    # 锁住目标行，保证检查状态到提交取消之间，Worker 无法同时写入完成状态。
    run = await db.scalar(
        _owned_runs(tenant_id, user_id).where(AgentRun.id == run_id).with_for_update()
    )
    if run is None or run.status == AgentRunStatus.CANCELLED:
        return run
    if run.status not in (AgentRunStatus.QUEUED, AgentRunStatus.RUNNING):
        raise RunConflict("只有排队中或执行中的 Run 可以取消。")

    finished_at = await db.scalar(select(func.clock_timestamp()))
    run.status = AgentRunStatus.CANCELLED
    run.finished_at = finished_at
    run.deadline_at = None
    await db.commit()
    return run
```

API 侧是标准套路，挂在 `runs_router` 下：

```python
@runs_router.post("/{run_id}/cancel", response_model=AgentRunResponse)
async def cancel_agent_run(run_id: UUID, db: DBSession, current_user: CurrentUser):
    """取消排队中或执行中的 Run，返回取消后的记录。"""

    try:
        run = await agent_run_service.cancel_run(
            db, current_user.tenant_id, current_user.id, run_id
        )
    except agent_run_service.RunConflict as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail=str(exc)
        ) from exc
    return _require_run(run)
```

#### 9.9.2 为什么先锁行

这里有个竞争窗口，得把画面想出来：API 读到状态是 `running`，正准备改成 `cancelled`；同一瞬间 Worker 也写完了 `completed` 并提交。两边都基于「我看到的状态」做判断，最后写的人赢，状态机就乱了。`with_for_update()` 锁住这一行之后，Worker 的写回要么排在取消提交之前（那就正常完成），要么排在之后（那时它读到的已经不是 `running`，写不进去）。锁干的就这一件事：**把「检查 + 修改」变成原子操作。**

另外两个小决定：重复取消返回 200 而不是报错——网络重试太常见了，取消两次和取消一次效果一样，就该返回一样的结果；`deadline_at = None` 顺手清掉，取消的记录不再参与超时扫描。

那 Worker 怎么发现被取消了？前面 Worker 代码里的监控循环每秒调一次 `is_running()`，用 `id + status + attempt` 三个条件去数据库问「这次尝试还在吗」。状态已被改成 `cancelled`，条件不成立，Worker 直接 return，正在跑的协程被取消。**API 和 Worker 两个进程之间唯一的通信渠道就是这张表。**

#### 9.9.3 验证

| 操作 | 预期 |
| --- | --- |
| Worker 停着，提交一条新 Run 再取消 | 200，返回 `cancelled`；再取消一次仍是 200 |
| 启动 Worker | 日志里没有任何领取这条记录的输出，详情一直 `cancelled`，`attempt=0` |
| 取消一条已完成的 Run | 409 |
| 用另一个账号（同租户）取消 | 404，查询范围不匹配 |

还有一个竞争得知道：取消和完成几乎同时发生时，**谁先成功提交谁决定终态**。取消先提交，Worker 写回时 `status='running'` 的条件不匹配，写回悄悄失败；完成先提交，取消接口锁行后读到 `completed`，返回 409。两种顺序数据库里都是干净的。

面试时可以这么讲：「取消分两种：排队中的直接改状态，Worker 永远不会领到；执行中的靠 Worker 每秒轮询数据库发现取消标志后主动停手。改状态前先 `FOR UPDATE` 锁行，避免和 Worker 的完成写回产生竞争。两个进程不直接通信，数据库就是它们的消息总线。」

### 9.10 第九步：超时——给每次执行划一条死线

两个场景逼出了「超时」：模型接口卡住不返回，Worker 一直干等；更糟的是 Worker 进程中途被 kill，它来不及写任何失败记录，这条 Run 就永远停在 `running`。解法是在领取时就写好 `deadline_at`（当前时间 + 超时配置），然后让两个机制来执行这条死线。

#### 9.10.1 机制一：执行中的软超时

Worker 的 `execute_run` 里用了 `asyncio.timeout(timeout_seconds)`——它给一段异步代码限定总时长，时间一到就地抛 `TimeoutError`，不讲情面。超时后走 except 分支，`error` 是预设的「Agent Run 执行超时。」，最后写 `failed`。超时时长由 `settings.AGENT_RUN_TIMEOUT_SECONDS` 配置，默认 120 秒。

还有个配套细节在 `complete_run` 里：写回成功状态的条件除了 `id + status + attempt`，还有 `deadline_at > 当前时间`。就算执行协程在死线边缘挤出了结果，只要过了截止时间，写回也会失败——用户宁可要一个明确的失败，也不要一个来路不明的迟到结果。

#### 9.10.2 机制二：过期扫描，给被 kill 的 Worker 收尾

```python
async def expire_runs(db: AsyncSession) -> None:
    """将超过截止时间的运行记录标记为失败，由调用方提交事务。

    Worker 进程中途退出时，后续 Worker 用这次扫描收尾。
    """

    await db.execute(
        update(AgentRun)
        .where(
            AgentRun.status == AgentRunStatus.RUNNING,
            AgentRun.deadline_at <= func.statement_timestamp(),
        )
        .values(**_failed_values(TIMEOUT_ERROR))
    )
```

`serve()` 的主循环每轮先跑一次这个扫描再领取任务。Worker 被 kill 后，它那条 `running` 记录的 `deadline_at` 终会过期——只要还有任何一个 Worker 活着（或者挂掉的 Worker 被重启），扫描就会把它改成 `failed`，用户就能发起重试。这就是 `deadline_at` 存在的全部意义：**它让「进程死了」这种没有任何通知的故障，变成一条能被别的进程发现的数据。**

配套索引也在这：`ix_agent_runs_deadline` 只索引 `status='running'` 的行，扫描永远走索引，不会全表扫。

#### 9.10.3 验证

超时不能真等 120 秒，通过测试控制：项目里有个专门的用例模拟「Worker 领取后进程消失」——把一条 Run 的 `deadline_at` 改成过去，再跑一次扫描，断言它变成 `failed`，用例在验收清单里列出。手工验证可以临时把 `AGENT_RUN_TIMEOUT_SECONDS` 调成 1，提交一条复杂消息，预期几秒后 `failed`，`error` 是超时文案。

排查提示：要是所有任务都秒变 `failed` 且错误是超时，先看超时配置是不是被调得太小；要是过期扫描不生效，看看扫描条件用的是 `statement_timestamp()`（当前语句时间）而不是事务起点的时间——本项目用前者，扫描行为和事务长短无关。

面试时可以这么讲：「超时靠两个字段、两个机制：领取时写 `deadline_at`，执行中用 `asyncio.timeout` 软超时；进程挂了没法写失败，就靠其他 Worker 的过期扫描兜底，把过期的 `running` 标成 `failed`。写回成功结果时也检查 `deadline_at`，超时后挤出来的结果不会被写进去。」

### 9.11 第十步：重试——沿用同一个 Run ID 再来一次

任务失败了，用户想再跑一次。这里有个小决策：是新建一条 Run，还是沿用原来的编号重跑？新建简单，但同一个任务散落好几条记录，历史断成碎片；沿用原 Run ID 重新排队，用户视角就是「这一单重办」，所有尝试都挂在同一个编号下面。本项目选后者。

先把 `attempt` 的语义理清：它记录这条 Run **被领取了几次**。首次排队是 0，Worker 第一次领取后变 1；第 1 次失败后重试接口把它改回 `queued`（编号不动），Worker 再领取时变 2。这样「第几次尝试」永远等于「被领取过几次」，不会因为重试操作虚增。

#### 9.11.1 关键代码

```python
MAX_ATTEMPTS = 3


async def retry_run(
    db: AsyncSession, tenant_id: UUID, user_id: UUID, run_id: UUID, attempt: int
) -> AgentRun | None:
    """将指定的失败尝试退回队列，沿用原 Run ID。

    attempt 是客户端从详情里读到的失败尝试编号。只有当前失败尝试匹配且
    未达到次数上限时才重新排队。下一次领取时由 Worker 增加编号。
    """

    run = await db.scalar(
        _owned_runs(tenant_id, user_id).where(AgentRun.id == run_id).with_for_update()
    )
    if run is None:
        return None
    if run.status != AgentRunStatus.FAILED or run.attempt != attempt:
        raise RunConflict("只能重试当前失败的尝试。")
    if run.attempt >= MAX_ATTEMPTS:
        raise RunConflict("该 Run 已达到尝试次数上限。")

    run.status = AgentRunStatus.QUEUED
    run.started_at = None
    run.finished_at = None
    run.error = None
    await db.commit()
    return run
```

API 侧的请求体带尝试编号：

```python
class AgentRunRetryRequest(BaseModel):
    """指定要重试的失败尝试，避免旧请求误触发新一轮重试。"""

    attempt: int = Field(ge=1, description="要重试的失败尝试编号")
```

```python
@runs_router.post(
    "/{run_id}/retry",
    response_model=AgentRunAccepted,
    status_code=status.HTTP_202_ACCEPTED,
)
async def retry_agent_run(
    run_id: UUID, data: AgentRunRetryRequest, db: DBSession, current_user: CurrentUser
):
    """用详情中的失败尝试编号发起重试，沿用原 Run ID。"""

    try:
        run = await agent_run_service.retry_run(
            db, current_user.tenant_id, current_user.id, run_id, data.attempt
        )
    except agent_run_service.RunConflict as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail=str(exc)
        ) from exc

    run = _require_run(run)
    return AgentRunAccepted(run_id=run.id, status=run.status)
```

#### 9.11.2 为什么要客户端传 attempt

整段重试里最关键的一行，是请求体里那个 `attempt`。设想：用户在第 1 次失败后点了重试，但网络延迟，这个请求迟迟没到；他等不及又点了一次，第 2 次重试成功入队，Worker 开始跑。这时第 1 个重试请求姗姗来迟——服务端要是只看「状态是不是 failed」，等第 2 次失败后它还能再触发一轮重试，用户的重复点击变成双倍执行。

请求体里带编号就是防这个：服务端比对「你说的那次失败」和「当前实际失败的那次」是不是同一次，不是就 409。迟到的旧重试请求自动失效。

另外两个细节：重试会把 `started_at`、`finished_at`、`error` 清空——上一轮的痕迹不该留到新一轮的详情里；`MAX_ATTEMPTS = 3` 封顶，防止一个永远失败的任务无限烧模型费。重试由用户发起，不做自动重试——那要配退避策略和告警，是另一个话题。

#### 9.11.3 验证

| 操作 | 预期 |
| --- | --- |
| 第 1 次执行失败后，详情读 `attempt`（应为 1），提交 `{"attempt": 1}` | 202，`status=queued` |
| 看详情 | `attempt` 还是 1（重试接口不动它），`error` 已清空 |
| Worker 领取后看详情 | `attempt=2`，状态 `running` 或最终态 |
| 对同一条已 `queued` 的 Run 再发一次重试 | 409，只能重试失败的尝试 |
| 提交 `{"attempt": 99}` | 409，编号不匹配 |

写回这一侧还有个配套机制要讲透。Worker 写成功或失败结果时，匹配条件是三个一起：**Run ID + 状态是 `running` + 尝试编号等于自己这次的编号**：

```python
def _running_attempt(run: AgentRun):
    """构造当前执行尝试的匹配条件，防止旧 Worker 写回已经重试的 Run。"""

    return (
        AgentRun.id == run.id,
        AgentRun.status == AgentRunStatus.RUNNING,
        AgentRun.attempt == run.attempt,
    )
```

为什么三个都要？设想第 1 次执行超时后用户重试，第 2 次已经开始（状态又是 `running`、编号是 2）；这时第 1 次那个卡死的协程居然返回了结果。它的 `run.id` 相同、状态条件也恰好成立，只有编号能把它拦下来——编号 1 对不上数据库里的 2，写回返回 False，旧结果作废。还记得设计字段时给 `attempt` 立的那个案吗？在这里正式结案。

面试时可以这么讲：「重试沿用原 Run ID，attempt 记录被领取次数、只在领取时加一。重试接口要求客户端带上从详情读到的失败编号，服务端比对后再重新排队——防止迟到的旧重试请求在新的尝试已经开始后又触发一次执行。Worker 写回时用 id + 状态 + 编号三重匹配，旧尝试的结果永远覆盖不了新尝试。」

### 9.12 第十一步：幂等键——同一请求发两遍，只办一次

先分清两种「重复」，它们的解法完全不同：

**同一次提交发了两遍。** 用户点了提交没看到响应（网络抖动），客户端自动重发。两次请求内容一模一样，不防护的话会建出两条 Run、执行两遍。这一步解决它。

**任务写了一半发生故障。** Agent 建完工单后挂了，重试会不会重复建单？这是事务问题，下一小步讲。

第一种的解法是幂等键。约定很简单：客户端每次提交可以带一个 `Idempotency-Key` 请求头，重发时带同一个键；服务端保证同一个键只产生一条 Run——就像外卖重复下单，钱也只扣一次。

#### 9.12.1 三层防护，缺一层都有洞

**第一层，数据库唯一约束。** 就是建表时的这条：

```python
UniqueConstraint(
    "tenant_id",
    "user_id",
    "idempotency_key",
    name="uq_agent_runs_idempotency_key",
)
```

注意组合里带上了 `tenant_id` 和 `user_id`：幂等是「同一租户下同一用户」范围内的，A 用户用过的键不影响 B 用户。把键单独做全局唯一反而是错的——两个不同用户碰巧用了同一个键，后者会被误伤。

**第二层，插入时声明冲突不报错。**

```python
    if idempotency_key is not None:
        # 用数据库唯一约束处理并发提交。两个请求同时插入时，也只会创建一条 Run。
        statement = statement.on_conflict_do_nothing(
            constraint="uq_agent_runs_idempotency_key"
        )

    run = await db.scalar(statement.returning(AgentRun))
```

为什么不能先 SELECT 查一下有没有，再决定插不插？因为两个请求可以同时到达，都查不到（对方还没提交），然后都插入——「检查」和「插入」之间没有原子性，这是先查后插的经典漏洞。交给数据库的唯一约束就不同了：撞约束时只有一条插得进去，天然原子。`on_conflict_do_nothing` 让撞上约束的那个请求不报错，当没插过。

**第三层，冲突后回查，并区分两种情况。** 撞约束时 `RETURNING` 返回空，`run is None`，于是回查那条已存在的记录：

```python
    if run is None:
        run = (
            await db.scalars(
                select(AgentRun).where(
                    AgentRun.tenant_id == tenant_id,
                    AgentRun.user_id == user_id,
                    AgentRun.idempotency_key == idempotency_key,
                )
            )
        ).one()
        if run.message != message:
            raise RunConflict("该幂等键已用于另一条消息。")
```

键相同**且消息相同**——这就是客户端说的那次重发，返回原 Run ID，绝不新建。键相同**但消息不同**——客户端拿旧键发了一条新消息，这是误用，返回 409 让它换一个键。同一个键永远指向同一条 Run，这就是幂等键的全部承诺。

#### 9.12.2 验证

用 curl 连发两次（`Idempotency-Key` 的值随便定，重发时不变）：

```bash
KEY="order-20261201-001"
curl -sS -X POST http://127.0.0.1:8000/api/v1/agent/runs \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: $KEY" \
  -d '{"message": "查询我的工单"}'
# 再原样执行一遍
```

预期：两次返回**同一个 `run_id`**，数据库里只有一条记录。然后把请求体里的消息改掉再发，预期 409。

排查提示：重发居然建了两条 Run？查查唯一约束是不是真的建上了（`\d+ agent_runs` 的索引部分）。返回 409 但你确认是重发？多半是消息内容有细微差别——多一个空格都算不同，幂等键认的是「完全相同的请求」。

面试时可以这么讲：「幂等不能靠先查后插，两个并发请求之间有窗口；我们把唯一约束建在租户、用户、幂等键三列上，插入用 `ON CONFLICT DO NOTHING`，冲突后回查原记录并校验消息一致，一致返回原 Run ID，不一致返回 409。约束里带租户和用户，幂等范围是发起人级别的。」

### 9.13 第十二步：工单写入和 Run 状态，为什么必须同一个事务

这是整章最核心的设计，前面几步都在为它铺垫，单独开一节，讲透。

#### 9.13.1 先看事故现场

设想用户对 Agent 说「帮我建一张网络故障的工单」。执行过程是：调模型 → 模型决定调 `create_ticket_tool` → 工具在数据库里 INSERT 一张工单 → 模型整理最终回答 → 写回结果。

现在假设在「INSERT 完工单」之后、「写回结果」之前出了岔子——模型接口断了，或者 Worker 被 kill。这时数据库里是什么状态？取决于工单是什么时候提交的：

**如果工具立刻提交了自己的事务**：工单已经落库，永久存在。但 Run 状态是 `failed`。用户看到失败，点重试，Agent 再建一张——同样的工单出现了两张，用户和客服都糊涂：到底处理哪张？

**如果工具不提交，只把 SQL 发出去**：写入还停在当前事务里，没人提交。Worker 失败时回滚，工单像没发生过一样。用户重试，Agent 重新建一张——从头到尾只有一张。

本项目选第二种。原则一句话：**「Agent 干的活」和「Run 的状态」要么一起生效，要么一起作废，绝不出现半成品。**

#### 9.13.2 机制是三个角色配合搭起来的

**第一，工具不提交，只 flush。** Worker 构造执行上下文时带上开关：

```python
        # 工单工具先把写入留在本事务，等 Agent 执行结束后统一提交。
        context = TicketAgentContext(
            db=db,
            tenant_id=run.tenant_id,
            user_id=run.user_id,
            commit_ticket_writes=False,
        )
```

工具内部（`ticket_tools.py`）把这个开关传给工单 Service：

```python
            ticket = await ticket_service.create_ticket(
                db=context.db,
                tenant_id=context.tenant_id,
                customer_id=context.user_id,
                data=ticket_data,
                commit=context.commit_ticket_writes,
            )
            context.ticket_ids.add(ticket.id)
```

`commit=False` 时 Service 只做 `flush`。flush 和 commit 的区别得掰清楚：**flush 是把待执行的 SQL 发给数据库——数据库返回工单 ID 了，但在提交之前，其他会话看不见这一行；commit 才是让所有人看见。** 打个比方：flush 是把话说出了口，commit 是按下发送键。说出口的话只有当面听见的人知道——Agent 后续步骤跟工单在同一个会话里，自己看得见自己刚写的行；没按发送键，外面的世界一无所知。

**第二，写回成功时，工单和状态一起提交。** Worker 执行结束时：

```python
        completed = await agent_run_service.complete_run(
            db,
            run,
            result=extract_agent_response(state["messages"]),
            ticket_id=ticket_id,
        )
        if completed:
            # 工单和成功状态一起生效。状态更新失败时，退出会话会回滚未提交的工单。
            await db.commit()
```

注意这个会话从头到尾只有一个：Agent 的工单写入、`complete_run` 的状态更新，全在同一个事务里。最后一次 `db.commit()` 把它们**作为一个整体**落库。任何一步失败——异常、取消、`complete_run` 返回 False——都走不到 commit，`async with` 块退出时未提交的工单写入随会话回滚，数据库里什么都没留下。

**第三，写回资格检查兜底。** `complete_run` 的更新条件是 `id + status + attempt + deadline_at` 四个都匹配。这次尝试要是已经被取消、已经超时、或者已经被新尝试取代，更新影响不到任何行，返回 False——工单照样回滚。不管失败以什么形式出现，半成品都进不了库。

#### 9.13.3 对照另一侧：查询类的 Run

「查询我的工单」这类 Run 没有写工单，事务里只有状态更新，同样的机制自然成立。`ticket_id` 字段也在这里派上用场：执行成功时，如果这次 Run 确认只建了一张工单（`context.ticket_ids` 里恰好一个），就把它的 ID 存进 `ticket_id`，用户之后能从详情直接跳到那张工单；列表查询、多张工单的情况就没有值。

同步接口那边为什么不受影响？`/agent/chat` 直接执行，上下文里 `commit_ticket_writes` 用默认值 True，工具建完工单当场提交——同步请求的结果跟着响应一起回去，即时提交是合理的。同一个工具，两处调用，提交时机由调用方决定，这就是把 `commit` 做成参数而不是写死的原因。

#### 9.13.4 验证

两个用例专门测这件事，都在 `backend/tests/test_agent_runs.py` 里：

- `test_failure_rolls_back_ticket_and_retry_commits_once`：让 Agent 建完工单后失败，断言数据库里没有工单残留；重试成功后，断言只有一张工单。
- `test_interrupt_after_ticket_write_rolls_back`：模拟建完工单后执行被打断，断言同样的回滚行为。

```bash
cd backend
uv run pytest -q tests/test_agent_runs.py
```

预期全部通过。「执行到一半失败」这个时机手工验不动——总不能盯着屏幕掐着毫秒拔电源——测试通过 mock 把失败点精确卡在写单之后，这正是自动化测试在异步系统里的价值。

面试时可以这么讲：「Agent 写工单和 Run 状态更新必须在同一个事务——工具只 flush 不 commit，Worker 在确认这次尝试仍有写回资格之后，把工单 INSERT 和 status=completed 一起提交。任何失败路径都会回滚，所以『失败后重试会不会重复建单』这个问题在我们系统里不存在。写回资格用 id、状态、尝试编号、截止时间四重条件判定，旧尝试和超时的执行都写不进去。」

### 9.14 第十三步：最终验收——Swagger、日志、数据库、测试四路并查

功能都写完了，但「能跑」和「做对了」是两回事。最后一步收个尾：对照验收标准逐条过，手工能验的验掉，手工验不动的用自动化测试补。

#### 9.14.1 验收清单

| 验收项 | 怎么验 | 通过条件 |
| --- | --- | --- |
| 提交返回 202 和 `queued` | Swagger 提交 `POST /api/v1/agent/runs` | 响应体含 `run_id` 和 `status=queued` |
| Worker 独立执行 | 另一个终端启动 Worker | 日志出现 `attempt 1 running` → `attempt 1 completed` |
| 关闭页面不影响执行 | 提交后关掉 Swagger 标签页 | Worker 日志照常走完 |
| 凭原 ID 查回结果 | 重开 Swagger 调详情接口 | `200 completed`，`result` 含预置工单标题 |
| LangSmith 可追溯 | 用业务 `run_id` 搜 Trace | 有 LangGraph Trace，含模型调用和 `list_tickets_tool` |
| 多 Worker 不重复领取 | 起两个 Worker 进程 | 两个 `running` 日志对应不同 `run_id` |
| 幂等键不产生重复 | 同键连发两次，再换消息发第三次 | 前两次同 `run_id`，第三次 409 |
| 用户隔离 | 换同租户其他账号查详情 | 404，列表只显示自己的 Run |
| 租户隔离 | 换其他租户账号查详情 | 404 |
| 取消的 Run 不被执行 | Worker 停着时取消，再启动 Worker | 详情一直 `cancelled`，`attempt=0`，无领取日志 |
| 超时变 failed | 超时配置调小或跑对应测试 | `failed`，`error` 为超时文案 |
| 重试增加 attempt | 失败后带编号重试 | 重试后编号不变，Worker 领取后加一 |
| 旧尝试不覆盖新尝试 | 跑测试 `test_restarted_worker_expires_abandoned_attempt` | 旧尝试写回失败 |
| 建单后失败不残留工单 | 跑测试 `test_failure_rolls_back_ticket_and_retry_commits_once` | 失败无工单，重试成功只建一张 |
| 建单后被打断不残留 | 跑测试 `test_interrupt_after_ticket_write_rolls_back` | 回滚干净 |

自动化测试用独立的测试库（由 `TEST_DATABASE_URL` 指定），先初始化再跑：

```bash
cd backend
uv run python tests/init_test_db.py
uv run pytest -q tests/test_agent_runs.py
uv run pytest -q        # 全量回归
```

#### 9.14.2 一份完整实测记录

2026 年 12 月 1 日全量验收的实测结果，测试租户 + 标题含「路由器指示灯异常」的工单，留在这里供对照：

| 观测点 | 实测结果 |
| --- | --- |
| 18:56:19 | Swagger 收到 `202 queued`，保存 Run ID 后关闭标签页 |
| 18:56:27 至 18:56:29 | 独立 Worker 领取执行，从 `running` 到 `completed` 约 2.3 秒 |
| 重开 Swagger | 同一 ID 返回 `200 completed`，`attempt=1`，`error=null`，回答包含预置工单标题 |
| LangSmith | 用业务 Run ID 找到包含 `list_tickets_tool` 的 LangGraph Trace |
| 边界项 | 取消、幂等、隔离、回滚各项均通过对应测试 |
| 后端回归 | `uv run pytest -q` 全量通过，共 67 项 |

### 9.15 做完之后回头看：四个会话、三个提交点、七种残留

每一步都是被一个问题推着走到这里的。现在你已经有一条能跑通全流程的 Run 了，这一节不做新功能，就干一件事：把散落在各步里的东西拼成一张完整的图。这些内容放在开头讲没有意义——没踩过那些坑，看了也记不住；放在这里，每一步都能对上号。

#### 9.15.1 一次 Run 从头到尾经过四个数据库会话

四个会话连的是同一个数据库，但彼此看不见对方未提交的改动。

| 会话 | 谁创建 | 活多久 | 在里面做什么 |
| --- | --- | --- | --- |
| ① API 请求会话 | `get_db()` 依赖，每个 HTTP 请求一个 | 请求进来到响应返回 | 只做一件事：插入一行 `queued` |
| ② Worker 领取会话 | `serve()` 里的 `AsyncSessionLocal.begin()` | 一次循环，几毫秒 | 改状态为 `running`，`attempt+1`，写 `started_at` 和 `deadline_at` |
| ③ Worker 执行会话 | `_execute_attempt()` 里的 `async with AsyncSessionLocal()` | 从调模型到写回结果，通常几秒 | 查权限、调 Agent、写工单、写 `result` |
| ④ 监控与收尾会话 | `execute_run()` 里临时开的短会话 | 每 1 秒一次，或失败时一次 | 只读 `status`；失败时写 `failed` |

为什么必须拆成四个，而不是从头用一个：

1. **生命周期不一样。** API 会话必须跟着 HTTP 请求结束而结束，而 Agent 的执行要在请求结束之后才开始，物理上不可能共用。
2. **`AsyncSession` 不是并发安全的。** 一个会话底层对应一条数据库连接，一条连接同一时刻只能跑一条 SQL。所以执行期间不能一边让 Agent 用它，一边又拿它去查「用户是不是取消了」，只能另开会话。
3. **事务边界不一样。** 领取要尽早提交，结果要和工单写入一起提交。两件事必须分开控制，就不能塞进同一个事务。

打个比方好记：会话像办事窗口。① 是受理窗口，收单子、盖章、给你回执，然后窗口关闭。② 是调度台，把单子派给某个师傅，派完就放手。③ 是师傅的工作台，干活期间一直占着。④ 是巡查员，隔一会儿过来看一眼「这单还在吗」。

#### 9.15.2 这一行被提交了三次，每次都在解决一个问题

| 提交点 | 代码位置 | 不提交会怎样 |
| --- | --- | --- |
| 入队提交 | `enqueue_run()` 结尾的 `await db.commit()` | Worker 是另一个进程、另一个会话，读不到未提交的行，任务永远不执行 |
| 领取提交 | 退出 `serve()` 里 `async with AsyncSessionLocal.begin()` 时 | `FOR UPDATE` 的行锁一直被这个事务持有，其他 Worker 全被挡住；而且调模型要几秒钟，等于锁着数据库等人 |
| 结果提交 | `_execute_attempt()` 里 `complete_run()` 之后的 `await db.commit()` | 状态还是 `running`，用户查到的永远是「执行中」；工单写入也一起丢掉 |

第二个提交点最要命。领取的 SQL 是「选中一行为我加锁，然后改成 running」。如果拿着这个锁去调 DeepSeek，会同时发生两件坏事：

- 锁的持有时间从毫秒变成几秒，其他 Worker 全部排队等锁，吞吐量掉到 1；
- 数据库连接被长期占用，连接池很快耗尽，API 请求也拿不到连接。

所以代码里把「领取」单独包进一个 `begin()` 块：块结束时自动提交，行锁释放，`status=running` 也已经落盘。**其他 Worker 靠 `status` 过滤来避让，不是靠锁**——锁只负责让「同一时刻只有一个人能改这一行」，不负责让「别人不再看到它」。这两件事经常被混为一谈。

#### 9.15.3 状态什么时候变

```mermaid
stateDiagram-v2
    [*] --> queued: 提交接口写入
    queued --> running: Worker 领取，attempt 加一
    queued --> cancelled: 用户取消，attempt 保持 0
    running --> completed: 写回 result 并提交
    running --> failed: 抛异常，或超过 deadline_at
    running --> cancelled: 用户取消，Worker 下次检查时停手
    failed --> queued: 用户重试，沿用同一 Run ID
    completed --> [*]
    cancelled --> [*]
```

两条容易被忽略的规则：

- **`attempt` 只在 `queued → running` 时加一。** 重试接口把 `failed` 改回 `queued` 时不动它，所以「第几次尝试」始终等于「被领取过几次」，不会因为重试次数虚增。
- **`cancelled` 和 `completed` 是竞争关系。** 谁先成功提交谁决定终态。如果取消先提交，`complete_run()` 的 `WHERE status='running'` 就不匹配了，写回悄悄失败，工单跟着回滚；如果完成先提交，取消接口读到 `completed` 并返回 409。

#### 9.15.4 中途挂掉，数据库里会留下什么

这张表在排查时会真的用到。假设每一步都可能崩，逐个看残留：

| 崩在哪 | `agent_runs` 里的那一行 | 用户看到 | 怎么收拾 |
| --- | --- | --- | --- |
| 插入前或未提交就崩 | 什么都不留 | 请求报错，没有 `run_id` | 直接重发 |
| 入队提交了，Worker 没启动 | `queued`，`attempt=0` | 一直排队中 | 启动 Worker，数据没坏 |
| 领取提交了，Worker 进程被 kill | `running`，`deadline_at` 已过期 | 一直执行中 | 重启 Worker，扫描把过期记录改成 `failed` |
| 调模型抛异常 | `failed` + `error` 原文 | 失败，能看到原因 | 用详情里的 `attempt` 发起重试 |
| 执行超过 120 秒 | `failed` + 超时文案 | 失败 | 重试 |
| 工单已写、写回前崩 | `running`（未提交的工单随会话回滚） | 先执行中，后失败 | 重试，不会重复建单 |
| 写回成功但响应没送达 | `completed` | 下次查询能拿到结果 | 不用管 |

倒数第二行是整章最核心的设计，单独划重点：**工单的 INSERT 和 Run 的 `status='completed'` 必须在同一个事务里提交。** 否则会出现「工单已经建好了，但 Run 显示失败，用户重试又建了一张」的重复数据。这也是 Worker 构造 `TicketAgentContext` 时把 `commit_ticket_writes` 设成 `False` 的原因——工具只 `flush`，把 SQL 发给数据库但不提交，最后交给 Worker 统一 `commit`。

#### 9.15.5 面试时可以怎么讲

被问到「你们的异步 Agent 任务是怎么做的」，按这个顺序讲，30 秒能讲完且不空泛：

1. **先说问题。** 同步接口里 Agent 要跑几秒到几十秒，超过网关超时就被掐断，结果也留不下来。
2. **再说方案。** 用一张 `agent_runs` 表既当归档也当持久化队列。提交接口只写一行 `queued` 就返回 202 和 `run_id`。
3. **再说并发怎么解。** Worker 独立进程轮询，用 `SELECT ... FOR UPDATE SKIP LOCKED` 领取，多个 Worker 不会抢同一条。
4. **再说一致性怎么保。** 领取单独成一个短事务，提交后才调模型；执行时的工单写入和 Run 状态在同一个事务里提交，失败一起回滚；写回时用 `id + status + attempt` 三者匹配，防止旧尝试覆盖新尝试。
5. **最后说还差什么。** 现在是 PostgreSQL 当队列、每秒轮询一次，延迟在 1 秒级；要做实时进度需要 Run Event 表和 SSE。主动说边界，比被面试官问出来体面得多。

## 10. Run Event、SSE 与首版时间线

### 10.1 整体架构：Run Event 与 SSE

#### 10.1.1 为什么需要异步任务架构？

在企业级 Agent 系统中，Agent 执行任务通常不是瞬间完成的。

例如，用户向售后工单 Agent 发送：

> 帮我查询工单 10086 的处理情况，并分析客户为什么一直没有收到维修结果。

Agent 可能需要完成：

1. 创建后台任务。
2. 等待 Worker 领取任务。
3. 查询工单信息。
4. 调用大语言模型。
5. 执行工具调用。
6. 整理最终结果。
7. 保存执行结果。

整个过程可能持续几十秒甚至几分钟。

如果使用传统同步 HTTP 请求：

```http
POST /api/v1/agent/chat
```

前端必须等待后端完成所有工作，才能得到最终响应。

这会带来几个问题：

- 用户无法及时知道任务是否开始。
- 用户无法观察任务执行状态。
- 网络断开后，前端无法可靠恢复任务状态。
- 页面刷新后，难以恢复任务执行历史。
- 多个 Agent 任务同时执行时，难以独立管理。

因此，需要将两个概念分开：

**任务执行本身，与任务执行过程的实时通知。**

任务执行由后台 Worker 负责，实时通知由 SSE 负责。

#### 10.1.2 整体架构中有哪些核心角色？

本项目主要涉及六个核心角色。

**1. React 前端**

负责：

- 接收用户输入。
- 创建 Agent Run。
- 订阅 SSE 事件流。
- 加载历史事件。
- 管理前端任务状态。
- 合并历史事件和实时事件。
- 展示 Run 时间线。

项目目录：

```text
frontend/src/features/agent/
├── AgentPage.tsx
├── AgentChatProvider.tsx
├── api.ts
├── chat.ts
└── sse/
    ├── types.ts
    ├── sseParser.ts
    └── runEventStream.ts
```

**2. FastAPI 后端**

负责：

- 创建 Run。
- 查询 Run 详情。
- 查询历史事件。
- 提供 SSE 事件流。
- 处理任务取消和重试。
- 验证用户身份、权限和 Run 所有权。

**3. PostgreSQL**

持久化保存：

- AgentRun：任务当前状态。
- RunEvent：任务状态变化历史。

**4. Worker**

负责：

- 领取后台任务。
- 执行 Agent。
- 推动任务状态变化。
- 将状态变化及其对应事件写入数据库。

Worker 不需要直接连接浏览器，也不需要维护 SSE 连接。

**5. RunEvent**

记录一个 Run 的状态变化历史。

例如：

```json
[
  {"seq": 1, "status": "queued", "attempt": 0},
  {"seq": 2, "status": "running", "attempt": 1},
  {"seq": 3, "status": "completed", "attempt": 1}
]
```

**6. SSE**

Server-Sent Events，服务器发送事件。

它基于 HTTP，实现服务器向客户端持续推送事件。

在本项目中，SSE 负责将数据库中已经产生的 RunEvent 传递给 React 前端。

#### 10.1.3 AgentRun 与 RunEvent 有什么区别？

这是整个架构中最重要的基础概念之一。

**AgentRun：记录任务当前状态。**

例如：

```json
{
  "run_id": "run-001",
  "status": "completed",
  "attempt": 1
}
```

它回答：

> 这个任务现在怎么样了？

**RunEvent：记录任务过去发生过什么。**

例如：

```json
[
  {
    "seq": 1,
    "status": "queued",
    "attempt": 0
  },
  {
    "seq": 2,
    "status": "running",
    "attempt": 1
  },
  {
    "seq": 3,
    "status": "completed",
    "attempt": 1
  }
]
```

它回答：

> 这个任务经历了哪些状态变化？

两者不能相互替代。

只有 AgentRun，虽然知道任务当前状态，却无法完整还原历史。

只有 RunEvent，虽然拥有事件历史，却不适合直接替代任务当前状态记录。

因此，两者需要配合使用。

#### 10.1.4 整体架构是怎样的？

```mermaid
flowchart TD
    A["React 前端"] -->|"POST 创建 Run"| B["FastAPI REST API"]
    B --> C["AgentRun Service"]
    C --> D[("PostgreSQL")]

    D --> E["Worker 领取任务"]
    E --> F["执行 Agent"]
    F --> G["更新 AgentRun 状态"]
    G --> H["写入 RunEvent"]
    H --> D

    D --> I["历史事件 REST API"]
    D --> J["SSE Stream API"]

    I --> A
    J --> A

    A --> K["AgentChatProvider"]
    K --> L["Run 时间线 UI"]
```

注意：这是系统逻辑架构图，不代表所有模块之间都是直接函数调用。

尤其需要记住：

**Worker 与 SSE 是两条独立的链路。**

Worker 负责执行任务和写入数据库。

SSE 负责读取已经提交的事件并推送给浏览器。

它们通过 PostgreSQL 中的 RunEvent 联系起来。

#### 10.1.5 为什么数据库必须是事件事实来源？

假设不保存 RunEvent，而是由 Worker 直接向浏览器推送状态：

```python
await send_sse_event({
    "status": "running"
})
```

可能发生：

1. Worker 开始执行任务。
2. Worker 发送 running 消息。
3. 用户网络突然断开。
4. Worker 继续执行任务。
5. Agent 最终执行成功。
6. 用户重新打开页面。

如果事件只存在于网络传输过程中，没有持久化，用户可能无法恢复完整历史。

这就是通知丢失问题。

本项目采用：

```text
Worker 更新任务状态
        ↓
数据库事务
        ↓
同时保存 AgentRun 和 RunEvent
        ↓
事务提交
        ↓
SSE 查询数据库
        ↓
推送给前端
```

这样：

- SSE 断开不会导致数据库事件丢失。
- 前端重新连接可以重新查询遗漏事件。
- 页面刷新后可以重新加载历史。
- Worker 不依赖浏览器连接。
- 任务执行与事件传输相互独立。

**重要的一致性原则：**

AgentRun 状态更新与 RunEvent 写入必须在同一个数据库事务中。

否则可能发生：

情况一：

```text
AgentRun.status = completed
RunEvent 中没有 completed 事件
```

情况二：

```text
RunEvent 已经记录 completed
AgentRun 实际仍然是 running
```

两种情况都会造成数据不一致。

所以，状态变更与事件记录需要一起提交或一起回滚。

#### 10.1.6 REST API 与 SSE 分别负责什么？

本项目涉及以下接口：

| 接口                                   | 职责         |
| -------------------------------------- | ------------ |
| POST /agent/runs                       | 创建后台任务 |
| GET /agent/runs/{run_id}               | 查询任务详情 |
| GET /agent/runs/{run_id}/events        | 查询历史事件 |
| GET /agent/runs/{run_id}/events/stream | 订阅实时事件 |
| POST /agent/runs/{run_id}/retry        | 重试任务     |
| POST /agent/runs/{run_id}/cancel       | 取消任务     |

**REST API：**

- 创建任务。
- 查询任务。
- 查询历史。
- 取消任务。
- 重试任务。

**SSE：**

- 持续推送实时事件。
- 支持断线恢复。
- 让前端及时感知任务状态变化。

历史 REST 与实时 SSE 最终共同构建一条完整的前端时间线。

#### 10.1.7 为什么历史事件与实时事件需要合并？

假设数据库中已经存在：

```text
seq=1 queued
seq=2 running
```

前端加载历史时，Worker 又产生：

```text
seq=3 completed
```

这时可能出现：

- 历史 API 返回 seq 1、2。
- SSE 推送 seq 3。
- 历史 API 和 SSE 的返回顺序不确定。
- 同一个事件可能同时出现在历史响应和 SSE 推送中。

因此，前端不能简单地把收到的事件直接追加到数组末尾。

必须实现：

1. 通过 `run_id + seq` 识别事件。
2. 合并历史与实时事件。
3. 去除重复事件。
4. 按 seq 升序排列。
5. 处理异步请求和事件之间的竞态。

这些内容将在 10.8 深入讲解。

#### 10.1.8 本节核心知识总结

| 核心概念          | 主要职责               |
| ----------------- | ---------------------- |
| AgentRun          | 记录任务当前状态       |
| RunEvent          | 记录任务状态变化历史   |
| Worker            | 执行后台 Agent 任务    |
| PostgreSQL        | 持久化任务和事件       |
| REST API          | 创建、查询和操作任务   |
| SSE               | 推送实时事件           |
| AgentChatProvider | 管理前端任务与事件状态 |
| Run 时间线        | 展示任务执行历史       |

必须记住五条原则：

1. AgentRun 是任务，RunEvent 是任务事件历史。
2. Worker 负责执行任务，不负责向浏览器推送消息。
3. 数据库是事件事实来源，SSE 是传输方式。
4. REST 负责创建、查询和操作，SSE 负责实时通知。
5. 历史事件与实时事件必须合并，不能因为网络断开就丢失任务历史。

#### 10.1.9 面试题：为什么企业级 Agent 需要 RunEvent 和 SSE？

**参考回答：**

企业级 Agent 经常执行长时间运行的后台任务，传统同步 HTTP 请求无法很好地支持任务进度追踪和断线恢复。

因此，我们将任务执行和实时通知分离。

后端使用 AgentRun 记录任务当前状态，使用 RunEvent 持久化记录状态变化。Worker 独立执行任务，并在同一个数据库事务中更新任务状态和写入事件。

FastAPI 提供 REST API 查询任务和历史事件，并通过 SSE 推送实时事件。前端将历史 REST 数据和 SSE 实时事件合并，按照事件序号去重和排序，从而实现可靠的任务时间线。

这样即使浏览器断开连接或页面刷新，也可以重新加载历史事件并恢复任务展示。

### 10.2 AgentRun 生命周期与状态机

#### 10.2.1 Run 是什么？

Run 是一次后台 Agent 任务执行实例。

在最初的 Agent Chat 实现中，前端发送一条消息，后端直接执行 Agent，等待 Agent 完成后再返回结果。

这种方式在 Agent 执行时间较短时比较简单，但当 Agent 需要调用多个工具、访问外部系统、执行复杂业务流程时，就会出现问题：

1. Agent 执行时间可能很长，HTTP 请求需要一直等待。
2. 浏览器刷新或关闭，前端可能无法继续获得执行结果。
3. 请求超时后，前端无法确定 Agent 是否已经执行成功。
4. 用户无法方便地查看任务当前执行状态。
5. 系统难以支持任务重试、取消、历史记录和实时进度展示。

因此，企业级 Agent 系统通常需要将一次 Agent 执行抽象成一个独立的后台任务。

这个后台任务就是 **Run**。

例如，用户发送：

```text
帮我查询工单 WO-20261205-001 的处理情况。
```

系统创建一个 Run：

```json
{
  "id": "run-001",
  "status": "queued",
  "attempt": 0
}
```

这里的 Run 表示一次独立的 Agent 执行任务，而不是一次 HTTP 请求，也不是一条 SSE 连接。

#### 10.2.2 Run 与普通 HTTP 请求的区别

| 对比维度         | HTTP 请求        | Run              |
| ---------------- | ---------------- | ---------------- |
| 生命周期         | 通常较短         | 可以持续较长时间 |
| 执行位置         | 请求处理过程     | 后台 Worker      |
| 是否独立于浏览器 | 通常依赖请求连接 | 是               |
| 是否有业务状态   | 通常没有长期状态 | 有完整生命周期   |
| 是否支持重试     | 需要额外设计     | 可以设计任务重试 |
| 是否支持历史查询 | 通常不保留       | 可以持久化记录   |

需要特别注意：

**Run 的生命周期不依赖浏览器连接的生命周期。**

浏览器关闭，只意味着前端可能不再接收实时消息，并不意味着后台任务必须停止。

#### 10.2.3 Run 的五种状态

我们的项目中，Run 有五种状态。

**1. queued：等待执行**

表示 Run 已经创建，但还没有被 Worker 成功领取。

```json
{
  "status": "queued",
  "attempt": 0
}
```

这个阶段：

- Run 已经持久化到数据库。
- 后台任务等待 Worker 领取。
- Agent 尚未开始执行。
- attempt 为 0。

**2. running：正在执行**

表示 Worker 已经成功领取 Run，Agent 正在执行。

```json
{
  "status": "running",
  "attempt": 1
}
```

这个阶段可能正在：

- 调用 LLM。
- 调用工具。
- 访问业务数据库。
- 请求外部服务。
- 等待工具或外部服务返回。

`running` 不代表 Agent 一定正在生成文本，也可能正在等待工具执行。

**3. completed：执行成功**

表示 Agent 已经成功完成任务。

```json
{
  "status": "completed",
  "attempt": 1
}
```

这是终态。正常情况下，完成后的 Run 不会再次进入 running。

**4. failed：执行失败**

表示 Agent 执行失败，或者任务因为超时等原因被系统判定失败。

```json
{
  "status": "failed",
  "attempt": 1,
  "error": "Agent execution timeout"
}
```

`failed` 是终态，但在我们的项目设计中允许用户主动重试。

重试后，原来的 Run 会重新进入 `queued`。

**5. cancelled：执行已取消**

表示 Run 已经被用户或系统取消。

```json
{
  "status": "cancelled",
  "attempt": 1
}
```

取消可能发生在：

- Run 还处于 queued 状态。
- Run 已经处于 running 状态。

`cancelled` 属于终态，正常情况下不能再次恢复执行。

#### 10.2.4 Run 状态机

Run 不是可以随意修改状态的普通数据库记录，它有明确的状态转换规则。

```mermaid
stateDiagram-v2
    [*] --> queued: 创建 Run

    queued --> running: Worker 领取

    running --> completed: 执行成功
    running --> failed: 执行失败或超时

    queued --> cancelled: 用户取消
    running --> cancelled: 用户取消

    failed --> queued: 用户重试

    completed --> [*]
    cancelled --> [*]
```

状态转换关系：

| 当前状态 | 目标状态  | 触发原因       |
| -------- | --------- | -------------- |
| 无       | queued    | 创建 Run       |
| queued   | running   | Worker 领取    |
| running  | completed | Agent 执行成功 |
| running  | failed    | Agent 执行失败 |
| running  | failed    | 执行超时       |
| queued   | cancelled | 用户取消       |
| running  | cancelled | 用户取消       |
| failed   | queued    | 用户重试       |

**为什么需要限制状态转换？**

假设系统允许：

```text
completed → running
```

这意味着一个已经成功完成的任务可能再次执行，可能造成：

- 重复调用业务工具。
- 重复创建工单或发送通知。
- 重复修改业务数据。
- 重复产生外部系统副作用。

因此，状态转换必须由明确的业务规则控制，不能因为某个接口收到了请求，就直接修改数据库中的 status。

状态机负责定义业务上允许发生什么；数据库通过事务、行锁等机制保护并发修改。两者共同保证状态变化符合业务规则。

#### 10.2.5 attempt：执行尝试次数

一个 Run 可能执行失败，也可能被用户重试。

如果系统只记录当前状态，就无法区分这是第一次执行、第二次执行还是第三次执行。

因此，我们使用 `attempt` 记录 Run 实际开始执行的尝试次数。

**attempt 的递增时机：**

我们的项目采用以下规则：

只有 Worker 成功领取 Run，并将它从 `queued` 转换为 `running` 时，attempt 才递增。

完整过程：

**创建 Run：**

```json
{
  "status": "queued",
  "attempt": 0
}
```

**第一次被 Worker 领取：**

```json
{
  "status": "running",
  "attempt": 1
}
```

**第一次执行失败：**

```json
{
  "status": "failed",
  "attempt": 1
}
```

**用户重试：**

```json
{
  "status": "queued",
  "attempt": 1
}
```

**第二次被 Worker 领取：**

```json
{
  "status": "running",
  "attempt": 2
}
```

**第二次执行成功：**

```json
{
  "status": "completed",
  "attempt": 2
}
```

为什么 retry 时不立即增加 attempt？

因为 retry 只是将任务重新放回队列，并不代表已经开始了新一轮执行。

```text
failed → queued
```

这一步只是重新排队。

真正开始新一轮执行的是：

```text
queued → running
```

因此，attempt 应当在 Worker 成功领取任务时递增。

**Run 与 attempt 的关系：**

```text
Run-001
  │
  ├── Attempt 1
  │     └── failed
  │
  ├── Attempt 2
  │     └── failed
  │
  └── Attempt 3
        └── completed
```

这里需要记住：

**重试不是创建一个新的 Run，而是让原来的 Run 重新进入执行队列。**

因此：

- `run_id` 保持不变。
- `attempt` 随成功领取次数增加。
- Run 的历史事件继续保留。
- 新一轮执行会在原有事件历史上继续追加事件。

#### 10.2.6 Run 状态与 RunEvent 的关系

AgentRun 和 RunEvent 是两个不同职责的数据模型。

**AgentRun 保存当前状态。**

例如：

```json
{
  "id": "run-001",
  "status": "running",
  "attempt": 2
}
```

它回答的是：

**这个 Run 现在处于什么状态？**

但它无法完整回答：

- 之前什么时候进入 queued？
- 第一次什么时候开始执行？
- 第一次为什么失败？
- 用户什么时候重试？
- 第二次什么时候开始执行？

**RunEvent 保存状态变化历史。**

例如：

| run_id  |  seq | status    | attempt |
| ------- | ---: | --------- | ------: |
| run-001 |    1 | queued    |       0 |
| run-001 |    2 | running   |       1 |
| run-001 |    3 | failed    |       1 |
| run-001 |    4 | queued    |       1 |
| run-001 |    5 | running   |       2 |
| run-001 |    6 | completed |       2 |

这样，系统不仅知道 Run 当前已经完成，还能够还原它经历过的完整状态变化过程。

**状态与事件必须保持一致。**

当 Run 从：

```text
queued → running
```

系统需要同时完成两件事：

1. 更新 AgentRun.status 和 attempt。
2. 写入一条 `status_changed` 类型的 RunEvent。

这两项操作必须在同一个数据库事务中完成。

```text
BEGIN

UPDATE agent_runs
SET status = 'running',
    attempt = attempt + 1
WHERE id = 'run-001';

INSERT INTO run_events (
    run_id,
    seq,
    event_type,
    status,
    attempt
)
VALUES (
    'run-001',
    2,
    'status_changed',
    'running',
    1
);

COMMIT
```

如果事务失败，状态和事件应该一起回滚。

不能出现：

- Run 已经变成 running，但是没有 running 事件。
- 数据库已经写入 running 事件，但是 Run 实际仍然是 queued。

这是企业级系统中非常重要的一致性要求。

#### 10.2.7 浏览器连接与 Run 生命周期

我们的项目使用 SSE 向前端推送 Run 状态变化。

但需要区分两个独立的生命周期：

```text
Run 生命周期：

queued → running → completed


SSE 连接生命周期：

连接建立 → 接收事件 → 连接断开
```

它们之间存在联系，但不是同一个东西。

**浏览器关闭后会发生什么？**

假设：

1. 用户发送消息。
2. 后端创建 Run。
3. Worker 开始执行。
4. 用户关闭浏览器。

此时：

- SSE 连接断开。
- 前端不能继续接收实时事件。
- 后台 Worker 仍然可以继续执行。
- Run 的状态仍然由后端负责管理。

因此：

**SSE 断开不应该自动导致 Run 取消。**

**重新打开页面后如何恢复？**

前端可以重新连接 SSE，并使用历史事件接口恢复之前没有收到的事件。

例如：

```text
前端最后成功处理的事件：seq = 5

浏览器重新打开页面

请求历史事件：
GET /runs/run-001/events?after_seq=5

重新订阅 SSE：
GET /runs/run-001/events/stream
Last-Event-ID: 5
```

这样，前端可以继续接收后续事件，而不需要重新执行 Agent。

#### 10.2.8 本节核心知识总结

**必须掌握的概念**

| 概念      | 含义                        |
| --------- | --------------------------- |
| Run       | 一次后台 Agent 任务执行实例 |
| queued    | 等待 Worker 领取            |
| running   | Worker 已领取，正在执行     |
| completed | 执行成功                    |
| failed    | 执行失败                    |
| cancelled | 执行已取消                  |
| attempt   | 实际开始执行的尝试次数      |
| RunEvent  | Run 生命周期中的历史事件    |
| SSE       | 向前端实时传输事件的机制    |

**必须记住的五条原则**

1. Run 是独立于 HTTP 请求和浏览器连接的后台任务。
2. Run 的状态变化必须遵循状态机规则。
3. attempt 只在 Worker 成功领取任务时递增。
4. retry 是原 Run 重新入队，不是创建新的 Run。
5. Run 状态变化与对应 RunEvent 必须在同一事务中提交。

**面试时如何解释 Run？**

> 在企业级 Agent 系统中，我不会让前端 HTTP 请求直接承载整个 Agent 执行过程，而是将一次 Agent 执行抽象为一个独立的 Run。
>
> Run 具有完整的生命周期，包括 queued、running、completed、failed 和 cancelled 等状态，由后台 Worker 负责执行和推进状态。
>
> 同时，我会使用 attempt 记录实际执行次数，支持失败重试；使用 RunEvent 持久化每次状态变化；再通过 SSE 将事件实时推送给前端。
>
> 这样可以把任务执行、状态管理、历史追踪和前端实时展示解耦，提升系统的可靠性和可恢复性。

### 10.3 RunEvent 事件模型与事件持久化

本节目标：

建立一套完整的 RunEvent 事件模型，使系统不仅能够知道 AgentRun 当前处于什么状态，还能够还原一次 Run 从创建、执行到完成的完整过程，并为后续 Agent Step 事件、Tool 执行事件、SSE 实时推送和前端时间线提供统一的数据基础。

#### 10.3.1 为什么需要 RunEvent？

在后台 Agent 系统中，AgentRun 负责保存一次任务当前的执行状态。

例如：

```json
{
  "id": "run-001",
  "status": "completed",
  "attempt": 2
}
```

我们知道这个 Run 已经执行成功，并且经历了两次执行尝试。

但是，仅凭 AgentRun，我们无法知道：

- 它什么时候创建？
- 第一次什么时候开始执行？
- 第一次为什么失败？
- 用户什么时候发起重试？
- 第二次什么时候开始执行？
- 它最终什么时候完成？

**AgentRun 只能告诉我们当前状态，不能完整表达状态变化过程。**

因此，我们需要 RunEvent。

RunEvent 用于持久化记录 Run 生命周期中发生的重要事件，使系统能够还原任务的执行历史。

例如：

|  seq | status    | attempt | 含义           |
| ---: | --------- | ------: | -------------- |
|    1 | queued    |       0 | 创建任务       |
|    2 | running   |       1 | 第一次领取     |
|    3 | failed    |       1 | 第一次执行失败 |
|    4 | queued    |       1 | 用户重试       |
|    5 | running   |       2 | 第二次领取     |
|    6 | completed |       2 | 第二次执行成功 |

因此：

- AgentRun 是当前状态。
- RunEvent 是历史记录。
- 两者共同构成可追踪的后台任务生命周期。

#### 10.3.2 RunEvent 的数据结构

项目当前 RunEvent 的核心字段：

```python
class RunEvent:
    run_id: str
    seq: int
    event_type: str
    status: str
    attempt: int
    error: str | None
    created_at: datetime
```

字段说明：

| 字段       | 含义                        |
| ---------- | --------------------------- |
| run_id     | 所属 Run 的 ID              |
| seq        | 当前 Run 内的事件序号       |
| event_type | 事件类型                    |
| status     | 事件发生后的 Run 状态       |
| attempt    | 对应的执行尝试次数          |
| error      | 失败原因，没有错误时为 null |
| created_at | 事件创建时间                |

其中：

- `run_id` 标识事件所属的 Run。
- `seq` 标识同一个 Run 内的事件顺序。
- `event_type` 标识发生了什么类型的事件。

需要注意：上面的结构是当前状态事件模型的字段描述，并不意味着未来所有类型的事件都必须使用完全相同的业务字段。

随着 Step 和 Tool 事件加入，需要扩展事件模型，同时保持原有状态事件的兼容性。

#### 10.3.3 run_id 与 seq

**run_id：标识事件属于哪个 Run。**

系统中可能同时存在很多 Run：

```text
run-001
run-002
run-003
```

每个 Run 都有自己独立的事件历史。

**seq：标识同一个 Run 内的事件顺序。**

例如：

| run_id  |  seq | status    |
| ------- | ---: | --------- |
| run-001 |    1 | queued    |
| run-001 |    2 | running   |
| run-001 |    3 | failed    |
| run-001 |    4 | queued    |
| run-001 |    5 | running   |
| run-001 |    6 | completed |

为什么不直接使用 `created_at` 排序？

因为时间戳不适合作为严格的事件顺序依据：

1. 多条事件可能拥有相同时间戳。
2. 数据库时间精度可能有限。
3. 不同机器之间可能存在时钟偏差。

因此，我们使用递增的 `seq` 明确事件顺序。

**一条事件的唯一身份是** `**(run_id, seq)**`**。**

#### 10.3.4 event_type 与 status 的区别

`event_type` 表示发生了什么类型的事件。

`status` 表示这条事件记录的状态值。

例如：

```json
{
  "event_type": "status_changed",
  "status": "running"
}
```

含义是：

发生了一次状态变更事件，变更后的状态是 running。

两者不是同一个概念。

当前项目首版的事件类型只有：

```text
status_changed
```

未来需要扩展 Agent Step 和 Tool 事件。

扩展时必须明确每种事件的语义和消费契约，不能把不同层级的事件随意混用。

#### 10.3.5 RunEvent 的复合主键

项目采用：

```sql
PRIMARY KEY (run_id, seq)
```

即复合主键。

例如：

```text
(run-001, 1)
(run-001, 2)
(run-002, 1)
(run-002, 2)
```

不同 Run 的事件序号相互独立。

使用复合主键可以直接表达：

**某个 Run 的第几条事件。**

它保证：

- 同一个 Run 内，seq 不能重复。
- 不同 Run 可以拥有相同的 seq。
- 每条事件都有明确的唯一身份。

#### 10.3.6 如何生成下一个 seq？

假设 run-001 当前已经有三条事件：

```text
seq = 1
seq = 2
seq = 3
```

下一条事件应该使用：

```text
seq = 4
```

项目使用以下思路：

```sql
SELECT MAX(seq)
FROM run_events
WHERE run_id = :run_id;
```

然后：

```python
next_seq = (max_seq or 0) + 1
```

但是，单纯使用 `MAX(seq) + 1` 存在并发问题。

**并发问题示例：**

```text
事务 A：查询 MAX(seq) = 3
事务 B：查询 MAX(seq) = 3

事务 A：准备插入 seq = 4
事务 B：准备插入 seq = 4
```

两个事务都可能尝试插入相同的序号，最终产生复合主键冲突。

**项目解决方案：先锁定 AgentRun 父记录。**

```text
事务 A：
    锁定 AgentRun
        ↓
    查询 MAX(seq)
        ↓
    计算 next_seq
        ↓
    插入 RunEvent
        ↓
    提交事务
        ↓
    释放锁

事务 B：
    等待 AgentRun 锁释放
        ↓
    获得锁
        ↓
    查询最新 MAX(seq)
        ↓
    计算 next_seq
```

这里必须记住两个条件：

1. 调用方必须先锁定 AgentRun 行。
2. 父记录锁必须一直持有到事务提交。

因此：

**MAX(seq) + 1 本身不具备并发安全性，安全性来自父 Run 行锁。**

#### 10.3.7 状态变化与事件写入必须在同一个事务

这是 RunEvent 设计中最重要的工程原则。

假设 Run 从：

```text
queued → running
```

系统需要同时完成：

1. 修改 AgentRun.status。
2. 增加 AgentRun.attempt。
3. 写入一条 running 事件。

正确方式：

```text
BEGIN

更新 AgentRun
写入 RunEvent

COMMIT
```

如果任何一步失败：

```text
ROLLBACK
```

两个操作一起成功，或者一起失败。

**错误情况一：状态更新成功，事件写入失败。**

```text
AgentRun.status = running

RunEvent 没有 running 事件
```

系统知道任务已经运行，却没有对应的历史记录。

**错误情况二：事件写入成功，状态更新失败。**

```text
AgentRun.status = queued

RunEvent 却记录了 running
```

历史事件与真实状态不一致。

因此，状态更新与事件写入必须处于同一个数据库事务中。

#### 10.3.8 为什么事件服务不能自行 commit？

项目中的事件服务执行 `flush()`，但不自行 `commit()`。

原因是：

事件服务应该参与调用方的业务事务，而不是擅自结束事务。

例如：

```python
async def change_run_status(db, run):
    # 调用方负责事务边界

    run.status = AgentRunStatus.RUNNING

    await record_status_event(
        db=db,
        run=run,
        status=AgentRunStatus.RUNNING,
    )

    # 由调用方统一提交
```

`flush()` 会将待执行的 SQL 发送到数据库，但不会提交事务。

因此，调用方仍然可以：

- 继续执行其他数据库操作。
- 在发生错误时回滚整个事务。
- 统一提交状态修改和事件写入。

需要区分：

| 操作     | 含义                         |
| -------- | ---------------------------- |
| flush    | 将待执行 SQL 刷入数据库事务  |
| commit   | 提交事务，使事务结果正式生效 |
| rollback | 回滚当前事务中的修改         |

#### 10.3.9 哪些业务操作需要写入 RunEvent？

项目中，重要的 Run 状态变化都需要记录事件。

| 业务操作    | 状态变化                   | 是否记录事件 |
| ----------- | -------------------------- | ------------ |
| 创建 Run    | 无 → queued                | 是           |
| Worker 领取 | queued → running           | 是           |
| Agent 成功  | running → completed        | 是           |
| Agent 失败  | running → failed           | 是           |
| 用户取消    | queued/running → cancelled | 是           |
| 用户重试    | failed → queued            | 是           |
| 超时扫描    | running → failed           | 是           |

还需要遵循一个原则：

**只有真正成功的状态变更，才应该写入事件。**

例如：

- 重复取消一个已经 cancelled 的 Run，不应该重复写事件。
- 幂等请求没有创建新 Run，不应该重复写创建事件。
- 旧 Worker 已经失去写回资格，不应该写入虚假的 completed 事件。

事件必须反映真实发生的业务变化，而不是记录每一次请求尝试。

#### 10.3.10 为什么还需要 Agent Step 事件？

Run 状态事件只能描述整个任务的生命周期。

例如：

```text
queued → running → completed
```

但是，当 Run 进入 running 后，系统并不知道 Agent 内部执行了什么。

例如用户提交：

> 我的智能手表无法开机，已经充电两个小时了。

Agent 可能经历：

```text
理解用户问题
    ↓
查询相关售后工单
    ↓
分析故障原因
    ↓
生成处理建议
```

如果只记录 Run 状态，前端只能显示：

```text
Agent 正在执行……
```

无法展示具体执行过程。

因此，需要引入 Agent Step 事件。

**Run 表示一次完整任务，Step 表示任务内部的执行步骤。**

一个 Run 可以包含多个 Step。

| 层级 | 代表什么                                       |
| ---- | ---------------------------------------------- |
| Run  | 一次完整的后台 Agent 任务                      |
| Step | Run 内部的一次具体执行步骤                     |
| Tool | Step 或 Agent 执行过程中发生的一次具体工具调用 |

#### 10.3.11 结合 LangGraph 理解 Step

项目中的 LangGraph 图结构包含以下节点：

```python
graph.add_node("agent", agent_node)
graph.add_node("tools", ToolNode(TICKET_TOOLS))
graph.add_node("complete", complete_node)
graph.add_node("error", error_node)
```

执行关系可以表示为：

```mermaid
flowchart TD
    A([START]) --> B[agent]
    B -->|需要调用工具| C[tools]
    C --> B
    B -->|正常结束| D[complete]
    B -->|执行失败| E[error]
    D --> F([END])
    E --> F
```

这里有一个重要细节：

**同一个 LangGraph 节点可能在一次 Run 中执行多次。**

例如：

```text
第一次执行 agent
    ↓
执行 tools
    ↓
第二次执行 agent
    ↓
执行 tools
    ↓
第三次执行 agent
    ↓
执行 complete
```

所以不能简单认为：

```text
一个 Run = 一个 Agent Step
```

也不能仅使用节点名称作为 Step 的唯一身份。

#### 10.3.12 step_id：区分步骤执行实例

假设 `agent` 节点在一次 Run 中执行了三次。

虽然节点名称相同，但是它们是三个不同的执行实例。

因此需要使用独立的 `step_id`：

```text
run-001

step-001：agent 第一次执行
step-002：agent 第二次执行
step-003：agent 第三次执行
```

需要区分：

- `run_id`：标识整个后台任务。
- `step_id`：标识一次具体的步骤执行实例。
- `step_name`：标识逻辑节点名称。

同一个节点执行多次，应该产生不同的 `step_id`。

#### 10.3.13 Step 的生命周期事件

一个 Step 至少需要表达三个生命周期事件：

| 事件类型       | 含义             |
| -------------- | ---------------- |
| step_started   | 某个步骤开始执行 |
| step_completed | 某个步骤成功完成 |
| step_failed    | 某个步骤执行失败 |

例如：

```json
{
  "run_id": "run-001",
  "seq": 3,
  "event_type": "step_started",
  "step_id": "step-002",
  "step_name": "agent",
  "created_at": "2026-12-06T10:00:00Z"
}
```

步骤完成后：

```json
{
  "run_id": "run-001",
  "seq": 4,
  "event_type": "step_completed",
  "step_id": "step-002",
  "step_name": "agent",
  "created_at": "2026-12-06T10:00:01Z"
}
```

注意：

`step_started` 和 `step_completed` 是两条不同的事件，但它们通过相同的 `step_id` 关联到同一个步骤执行实例。

#### 10.3.14 Step 事件与全局 seq

Step 事件不能拥有独立于 RunEvent 的序号体系。

例如：

|  seq | event_type     | 说明           |
| ---: | -------------- | -------------- |
|    1 | status_changed | Run 创建       |
|    2 | status_changed | Run 开始执行   |
|    3 | step_started   | agent 节点开始 |
|    4 | step_completed | agent 节点完成 |
|    5 | step_started   | tools 节点开始 |
|    6 | step_completed | tools 节点完成 |
|    7 | status_changed | Run 完成       |

这里所有事件共享同一个 Run 级别的递增序号。

为什么？

因为后续 SSE 需要按照 `seq` 进行：

- 事件排序。
- 重复事件过滤。
- 断点恢复。
- 历史事件与实时事件合并。

如果状态事件和 Step 事件使用不同的序号体系，前端就无法可靠地还原完整事件顺序。

**一个 Run 的所有事件必须共享统一的 seq。**

#### 10.3.15 Step 事件与 Tool 事件必须分开

这是事件模型扩展时的重要设计边界。

假设 LangGraph 正在执行 `tools` 节点。

这个节点内部可能调用多个工具：

```text
tools 节点
  ├── get_ticket_detail
  ├── search_knowledge_base
  └── update_ticket_status
```

其中：

- `tools` 节点属于 Agent 执行步骤。
- `get_ticket_detail` 等属于具体的工具调用。

两者不是同一个层级。

因此，事件体系应该区分：

| 事件层级        | 事件示例                                  |
| --------------- | ----------------------------------------- |
| Run 状态事件    | status_changed                            |
| Agent Step 事件 | step_started、step_completed、step_failed |
| Tool 执行事件   | tool_started、tool_completed、tool_failed |

本节重点学习 RunEvent 统一事件模型以及 Step 事件。

具体 Tool 调用的事件捕获、参数设计和执行结果记录，放在下一节 10.4 Tool 执行事件中处理。

#### 10.3.16 事件模型扩展时需要考虑什么？

当前项目的 RunEvent 模型主要面向状态变化：

```python
run_id
seq
event_type
status
attempt
error
created_at
```

现在要增加 Step 事件，就必须考虑如何表达 Step 特有的信息。

例如：

```text
step_id
step_name
```

未来 Tool 事件还可能需要：

```text
tool_call_id
tool_name
```

但不能直接认定所有字段都应该成为 RunEvent 表中的独立列。

设计时需要考虑：

1. 不同事件类型是否共享相同字段？
2. 哪些字段是所有事件都必须具有的？
3. 哪些字段只对特定事件类型有意义？
4. 数据库约束如何保证事件数据合法？
5. 如何兼容已经存在的 status_changed 历史数据？
6. SSE API 和前端事件类型如何兼容扩展？

常见的设计方向包括：

- 使用公共字段加可选业务字段。
- 使用公共字段加结构化 payload。
- 根据事件类型建立更明确的业务字段约束。

具体采用哪种方式，必须结合当前 SQLAlchemy 模型、数据库迁移、Pydantic Schema、SSE 数据契约和前端类型共同确定。

**不能只修改数据库模型，而忽略整个事件消费链路。**

#### 10.3.17 事件捕获位置与持久化边界

Step 事件必须来自真实的 Agent 执行过程。

不能在前端根据 Run 状态猜测：

```text
Run running
    ↓
前端自行显示 agent 正在执行
```

这只是展示逻辑，并不代表真实执行事件。

正确思路是：

```text
LangGraph 节点开始执行
    ↓
捕获 Step 开始事件
    ↓
写入 RunEvent
    ↓
LangGraph 节点执行结束
    ↓
捕获 Step 完成或失败事件
    ↓
写入 RunEvent
```

在具体实现中，需要根据项目使用的 LangGraph 版本和真实执行入口，确认适合的节点生命周期回调或运行时事件机制。

不能凭空假设某个 Hook 一定存在，也不能仅凭节点名称推断执行已经成功。

另外，Agent 执行过程与数据库事务有不同的生命周期：

- Agent 可能持续执行较长时间。
- 每个事件的数据库写入应该有明确的事务边界。
- 不应该为了维持一个 Agent 长事务而长期持有数据库连接。
- 事件写入失败时，需要明确处理策略，不能静默丢失事件。

具体的事务实现和回调方案应在代码施工前核对。

#### 10.3.18 事件历史查询与断点恢复

事件持久化之后，系统可以根据 Run 查询事件历史。

例如：

```sql
SELECT *
FROM run_events
WHERE run_id = :run_id
ORDER BY seq ASC;
```

也可以查询指定序号之后的事件：

```sql
SELECT *
FROM run_events
WHERE run_id = :run_id
  AND seq > :after_seq
ORDER BY seq ASC;
```

这为 SSE 断点恢复提供了基础。

例如：

```text
客户端已经收到 seq = 10
    ↓
SSE 连接断开
    ↓
客户端重新连接
    ↓
携带 after_seq = 10
    ↓
服务端查询 seq > 10 的事件
    ↓
继续推送
```

由于状态、Step 和 Tool 事件共享同一个 Run 级别的 seq，服务端可以统一查询和推送。

#### 10.3.19 本节核心知识总结

**必须掌握的知识点**

| 知识点        | 核心内容                      |
| ------------- | ----------------------------- |
| RunEvent      | 保存 Run 生命周期中的历史事件 |
| run_id        | 标识事件所属的 Run            |
| seq           | 标识同一个 Run 内的事件顺序   |
| 复合主键      | `(run_id, seq)`               |
| event_type    | 事件类型                      |
| status        | 事件发生后的 Run 状态         |
| attempt       | 对应的执行尝试次数            |
| MAX(seq)+1    | 计算下一条事件序号            |
| 父 Run 行锁   | 保证同一个 Run 的序号并发安全 |
| 数据库事务    | 保证状态和事件一致            |
| step_id       | 标识一次具体的步骤执行实例    |
| step_name     | 标识逻辑执行节点              |
| Step 生命周期 | started、completed、failed    |
| Tool 事件     | 与 Agent Step 分层设计        |

**必须记住的八条原则**

1. AgentRun 保存当前状态，RunEvent 保存历史变化。
2. `(run_id, seq)` 是一条事件的唯一身份。
3. 同一个 Run 内的事件必须按照 seq 顺序排列。
4. `MAX(seq) + 1` 必须配合父 Run 行锁才能安全使用。
5. Run 状态变更与 RunEvent 写入必须在同一个事务中提交。
6. 同一个 LangGraph 节点多次执行，必须区分不同的 Step 执行实例。
7. Run 状态事件、Step 事件和 Tool 事件应共享统一的 Run 级事件序号。
8. Step 事件必须来自真实的 Agent 执行过程，而不是前端推测。

#### 10.3.20 面试时如何解释 RunEvent？

> 在企业级 Agent 系统中，我会将当前任务状态与历史事件分开管理。
>
> AgentRun 保存当前状态，RunEvent 保存每一次重要状态变化。
>
> 每条事件使用 `(run_id, seq)` 作为复合主键，保证同一个 Run 内事件具有明确且唯一的顺序。
>
> 在并发写入时，我会先锁定 AgentRun 父记录，再通过 MAX(seq) + 1 分配下一个事件序号。
>
> 同时，状态修改与事件写入在同一个数据库事务中完成，避免当前状态与历史记录不一致。
>
> 当系统需要展示 Agent 内部执行过程时，我会进一步扩展 RunEvent，记录 Agent Step 的开始、完成和失败事件。
>
> 对于同一个 LangGraph 节点的多次执行，会使用独立的 step_id 区分执行实例。
>
> 状态事件、Step 事件和 Tool 事件共享同一个 Run 级别的 seq，从而保证历史查询、SSE 推送和前端时间线能够还原完整的执行顺序。

### 10.4 Tool 执行事件

#### 10.4.1 为什么需要 Tool 执行事件？

在企业级 Agent 系统中，仅记录 Step 的开始和结束是不够的。

例如，售后工单 Agent 执行一次查询物流任务：

```text
Run
 └── Step: 查询物流
      ├── Tool: get_ticket_tool
      └── Tool: get_logistics_tool
```

如果系统只记录 Step 事件，我们只能知道：

- 查询物流步骤开始了。
- 查询物流步骤结束了。

但我们不知道：

- 实际调用了哪些工具。
- 每个工具什么时候开始和结束。
- 工具是否正常执行。
- 工具返回的业务结果是否成功。
- 一个 Step 内部是否调用了多个工具。
- 同名工具是否被并发调用。

因此，需要在 RunEvent 体系中增加 Tool 执行事件。

#### 10.4.2 Step 与 Tool 的职责区别

Step 和 Tool 属于不同的执行层级。

| 对比     | Step                  | Tool                        |
| -------- | --------------------- | --------------------------- |
| 含义     | Agent 的执行步骤      | 具体工具调用                |
| 关注点   | Agent 在做什么        | Agent 调用了什么            |
| 标识     | step_id               | tool_id                     |
| 名称     | step_name             | tool_name                   |
| 生命周期 | Step 开始、完成、失败 | Tool 开始、完成、失败       |
| 数量关系 | 一个 Run 有多个 Step  | 一个 Step 可以调用多个 Tool |

需要注意：实际 LangGraph 中，Tool 可能通过独立的 ToolNode 执行，也可能由自定义节点调用，不能仅凭业务流程图假设所有 Tool 都属于同一个节点。

#### 10.4.3 Tool 事件的生命周期

第一版设计三个事件：

| event_type     | 含义                   |
| -------------- | ---------------------- |
| tool_started   | 工具开始执行           |
| tool_completed | 工具正常返回           |
| tool_failed    | 工具执行过程中发生异常 |

典型生命周期：

```mermaid
flowchart TD
    A[Tool 调用开始] --> B[tool_started]
    B --> C{执行结果}
    C -->|正常返回| D[tool_completed]
    C -->|抛出异常| E[tool_failed]
```

这里有一个重要区别：

`tool_completed` 表示工具正常返回，不代表业务操作一定成功。

例如：

```json
{
  "success": false,
  "error": "工单不存在"
}
```

工具正常返回了一个业务失败结果，因此仍然属于 `tool_completed`。

#### 10.4.4 Tool 执行结果与业务结果

必须区分两个维度。

**执行结果：**

工具代码是否正常执行并返回。

**业务结果：**

工具所请求的业务操作是否成功。

例如：

| 情况                         | 事件           | success |
| ---------------------------- | -------------- | ------- |
| 查询成功                     | tool_completed | true    |
| 工单不存在                   | tool_completed | false   |
| 工具正常返回但未提供业务结果 | tool_completed | null    |
| Python 执行异常              | tool_failed    | null    |

不能简单地把 `success=false` 转换为 `tool_failed`。

同样，`tool_failed` 也不意味着整个 Run 必然失败。Agent 或 ToolNode 可能捕获异常并继续执行。

#### 10.4.5 Tool 执行标识与 tool_call_id

一个 Run 可能多次调用同一个工具。

例如：

```text
Run A
 ├── get_ticket_tool
 ├── get_ticket_tool
 └── get_ticket_tool
```

因此不能只通过 `tool_name` 关联开始和结束事件。

本项目使用 Tool Runnable 的 `run_id` 作为 `tool_id`。

需要区分三个概念：

| 标识                 | 含义                      |
| -------------------- | ------------------------- |
| Step Runnable run_id | 某个 Graph 节点的执行标识 |
| Tool Runnable run_id | 某次工具执行的标识        |
| tool_call_id         | 模型生成的工具调用标识    |

它们不是同一个概念。

本项目第一版采用 Tool Runnable `run_id`，因为它可以直接关联 LangChain 事件流中的开始和结束事件。

#### 10.4.6 LangGraph Tool 事件的实际结构

本项目使用：

```python
graph.astream_events(
    inputs,
    version="v2",
)
```

通过探针实际验证了 LangGraph 1.2.24 环境中的 Tool 事件。

主要事件：

```text
on_tool_start
on_tool_end
on_tool_error
```

关键字段：

| 字段                    | 含义               |
| ----------------------- | ------------------ |
| event                   | 事件类型           |
| name                    | Tool 名称          |
| run_id                  | 当前 Tool 执行标识 |
| metadata.langgraph_node | 所属 Graph 节点    |
| data.input              | 工具输入           |
| data.output             | 工具输出           |

实际探针验证：

- start 和 end/error 的 `run_id` 相同。
- `run_id` 是合法 UUID。
- 同名 Tool 并发调用时，`run_id` 不同。
- 并发执行不保证开始和结束事件严格交替。
- `on_tool_end` 的 `data.output` 是 ToolMessage 对象。
- ToolMessage 的 `content` 可能是 JSON 字符串。
- 业务失败仍可能产生 `on_tool_end`。
- 真正的 Python 异常会产生 `on_tool_error`，随后事件流可能直接抛出异常。

这些结论来自实际探针，而不是仅凭文档推测。

#### 10.4.7 如何过滤真正的业务 Tool 事件？

不能记录所有 `on_tool_*` 事件。

因为 LangChain 内部可能存在其他 Runnable，也可能产生类似事件。

本项目采用三个过滤条件：

1. 事件类型必须是 `on_tool_start`、`on_tool_end` 或 `on_tool_error`。
2. Tool 名称必须属于业务工具白名单。
3. `metadata.langgraph_node` 必须是 `tools`。

业务工具白名单动态生成：

```python
BUSINESS_TOOL_NAMES = frozenset(
    tool.name for tool in TICKET_TOOLS
)
```

这样新增业务工具时，不需要手动维护第二份工具名称列表。

三个条件共同保证只记录当前业务 Agent 的 Tool 执行事件。

#### 10.4.8 Tool 业务结果解析

`on_tool_end` 的输出可能是 ToolMessage。

不能直接将整个对象转换成字符串并判断成功与否。

本项目从 ToolMessage 的 `content` 中解析 JSON，再读取 `success`。

示意：

```python
{
    "success": True,
    "ticket_id": "..."
}
```

结果映射：

```text
success=True
    → tool_completed(success=True)

success=False
    → tool_completed(success=False)

没有合法的 success
    → tool_completed(success=None)
```

如果业务工具正常返回，只是没有提供标准业务结果，不应伪造执行异常。

对于真正的 `on_tool_error`，记录 `tool_failed`。

#### 10.4.9 RunEvent 统一事件模型

本项目没有创建独立的 ToolEvent 表。

而是继续复用 RunEvent。

这样可以让：

- Run 状态事件。
- Step 执行事件。
- Tool 执行事件。

共享一套事件序列和持久化机制。

新增字段：

| 字段       | 类型          | 含义          |
| ---------- | ------------- | ------------- |
| tool_id    | UUID，可空    | Tool 执行标识 |
| tool_name  | String，可空  | 工具名称      |
| success    | Boolean，可空 | 业务执行结果  |
| error_type | String，可空  | 异常类型      |
| error      | 原有字段      | 安全错误描述  |

新增事件类型：

```python
TOOL_STARTED = "tool_started"
TOOL_COMPLETED = "tool_completed"
TOOL_FAILED = "tool_failed"
```

第一版不保存完整 Tool 输入和输出，避免敏感数据泄漏以及事件数据量过大。

同时，数据库 CHECK 约束和 Python 层校验共同保证事件结构合法。

特别注意：

```python
if success is not None and type(success) is not bool:
    raise ValueError(
        "success 只允许 True/False/None。"
    )
```

这里必须使用 `type()` 精确判断。

因为 Python 中：

```python
isinstance(1, bool)  # False
isinstance(True, int)  # True
```

`bool` 是 `int` 的子类。不能让整数 `1` 和 `0` 被当作合法布尔值写入事件。

#### 10.4.10 Tool 事件持久化与并发安全

新增：

```python
record_tool_event()
```

它复用已有的 `record_event()`，不重复实现事件序号生成逻辑。

持久化需要保证：

1. 锁定对应 AgentRun 父行。
2. 检查 Run 是否存在。
3. 检查 Run 是否处于 RUNNING。
4. 检查 attempt 是否匹配。
5. 使用 `populate_existing=True` 避免 Session identity map 中的旧数据。
6. 复用统一 seq。
7. 使用独立短事务。

为什么必须检查 attempt？

假设：

```text
Run 第一次执行：attempt=1
第一次执行超时
Run 被重新执行：attempt=2
```

如果第一次执行的旧 Worker 迟到写入事件，就可能污染第二次执行的时间线。

因此必须使用执行开始时保存的 attempt 快照，而不是事件发生时动态读取当前 attempt。

事件序号统一递增：

```text
seq=1  status_changed
seq=2  step_started
seq=3  tool_started
seq=4  tool_completed
seq=5  step_completed
```

这使得历史 API 和 SSE 可以使用同一排序规则。

#### 10.4.11 Tool 事件采集与异常处理

Tool 事件采集直接扩展现有的 `astream_events` 循环。

不重新执行 Graph，也不增加第二套监听器。

使用：

```python
active_tools: dict[UUID, str] = {}
```

以 `tool_id` 关联工具开始和结束事件。

执行流程：

```mermaid
flowchart TD
    A[收到 on_tool_start] --> B[检查事件类型和工具白名单]
    B --> C[检查 metadata.langgraph_node]
    C --> D[持久化 tool_started]
    D --> E[登记 active_tools]
    E --> F[收到结束事件]
    F --> G{事件类型}
    G -->|on_tool_end| H[解析 ToolMessage]
    G -->|on_tool_error| I[持久化 tool_failed]
    H --> J[持久化 tool_completed]
    I --> K[传播原异常]
```

异常处理原则：

- 正常返回：记录 `tool_completed`。
- 业务失败：仍记录 `tool_completed`，success 为 false。
- Python 异常：及时记录 `tool_failed`，随后传播原异常。
- `CancelledError`：单独处理并传播，不应吞掉取消信号。
- 数据库持久化异常：不能静默忽略。
- 事件流结束时仍有活动 Tool：记录诊断信息并清理内存状态，不伪造终结事件。

尤其需要注意：如果只看到 `tool_started`，不能直接断定 Tool 失败。也可能是结束事件持久化失败。

#### 10.4.12 API、SSE 与前端时间线

Tool 事件不需要独立 API，也不需要独立 SSE 连接。

继续复用 RunEvent 体系。

**后端 API**

历史事件序列化增加：

```text
tool_id
tool_name
success
error_type
```

并保留原有 `error` 字段。

**SSE**

继续使用统一外层事件：

```text
event: run_event
```

具体事件类型放在 payload 的 `event_type` 中。

例如：

```json
{
  "run_id": "...",
  "seq": 3,
  "event_type": "tool_started",
  "tool_id": "...",
  "tool_name": "get_ticket_tool"
}
```

断点续传仍然使用：

- seq
- Last-Event-ID

不引入第二套游标机制。

**前端**

RunEventType 增加：

```typescript
type RunEventType =
  | 'status_changed'
  | 'step_started'
  | 'step_completed'
  | 'step_failed'
  | 'tool_started'
  | 'tool_completed'
  | 'tool_failed'
```

历史 API 与 SSE 使用统一事件结构。

前端通过 `run_id + seq` 去重，并按照 seq 排序。

Tool 事件只更新时间线，不直接改变 Run 状态。只有 `status_changed` 才负责更新 Run 状态。

这样可以避免工具调用成功就错误地认为整个 Run 已经完成。

#### 10.4.13 测试策略与最终验收

Tool 事件需要覆盖多个层次。

| 测试层次      | 重点                                       |
| ------------- | ------------------------------------------ |
| 模型与持久化  | 字段、CHECK、事件序号、attempt 守卫        |
| Tool 事件采集 | 开始、正常返回、业务失败、异常             |
| 并发          | 同名 Tool 并发、事件关联                   |
| 异常处理      | CancelledError、持久化失败、生命周期不完整 |
| API           | 历史事件序列化                             |
| SSE           | 事件推送、断点续传                         |
| 前端          | 类型校验、去重、时间线展示                 |
| 迁移          | upgrade、downgrade、约束检查               |

本次最终验收结果：

| 验收项目         | 结果       |
| ---------------- | ---------- |
| 完整后端测试     | 164 passed |
| 完整前端测试     | 194 passed |
| TypeScript       | 0 error    |
| 前端生产构建     | 成功       |
| 数据库迁移验证   | 成功       |
| GitHub 代码审查  | 通过       |
| 三项审查问题修复 | 通过       |

最终提交：

```text
b5e4551b3507953879a0efcd6d65f8d8ca860420
```

#### 10.4.14 面试总结

面试官问：

**为什么 Agent 系统需要单独记录 Tool 执行事件？**

可以这样回答：

Step 事件描述的是 Agent 的执行步骤，而 Tool 事件描述的是具体工具调用。一个 Step 可能调用多个 Tool，如果只记录 Step，就无法准确观察工具调用过程，也无法区分工具执行异常和业务操作失败。

在工程实现上，我会将 Tool 事件统一纳入 RunEvent，通过 Tool Runnable 的 run_id 关联一次具体调用，通过 attempt 防止旧执行事件污染新一轮执行，并复用统一 seq 保证事件顺序。

后端使用数据库约束和 Python 校验保证事件结构正确，前端通过 SSE 接收增量事件，并与历史 API 使用统一的数据结构。

这样可以形成完整的 Run、Step、Tool 三层执行可观测体系。

### 10.5 SSE 服务端

#### 10.5.1 SSE 服务端的职责

SSE（Server-Sent Events）是一种基于 HTTP 的服务端单向推送机制。

在企业级 Agent 系统中，Agent 执行过程中会产生多种事件：

- Run 状态变化
- Step 开始、完成和失败
- Tool 开始、完成和失败

这些事件首先持久化到数据库中的 `run_events` 表，再由 SSE 服务端读取并推送给浏览器。

整体架构：

```text
Agent Worker
     |
     | 产生事件
     v
RunEvent Service
     |
     | 持久化
     v
run_events 数据表
     |
     | 查询新事件
     v
SSE Stream Service
     |
     | SSE Frame
     v
StreamingResponse
     |
     v
Browser
```

核心原则：

**数据库是事件的事实来源，SSE 是事件的传输通道。**

SSE 服务端不负责执行 Agent，也不负责决定 Run 的业务状态。

#### 10.5.2 SSE 服务端与普通 HTTP 请求的区别

普通 HTTP 请求通常具有以下生命周期：

```text
请求进入
   |
   v
处理业务
   |
   v
返回响应
   |
   v
请求结束
```

SSE 请求则不同：

```text
请求进入
   |
   v
身份认证
   |
   v
建立流式响应
   |
   v
持续查询事件
   |
   v
持续发送事件
   |
   v
连接结束
```

普通请求通常很快结束，而 SSE 连接可能持续几十秒甚至更久。

因此，不能简单地将普通请求的数据库资源管理方式照搬到 SSE。

#### 10.5.3 SSE Router 为什么需要独立

项目中普通 Run API 使用：

```python
runs_router = APIRouter(
    prefix="/runs",
    dependencies=[
        Depends(
            require_permission(
                agent_run_service.RUN_PERMISSION
            )
        )
    ],
)
```

SSE 则单独定义：

```python
sse_router = APIRouter(prefix="/runs")
```

原因是普通权限依赖可能使用 `yield Session`。

如果 SSE 直接挂在普通 Router 下，数据库 Session 可能一直存活到流式响应结束。

SSE 连接持续时间较长，这会造成数据库连接资源被长期占用。

因此项目采用：

- SSE 使用独立 Router。
- 在响应开始前完成认证和授权。
- 认证完成后关闭数据库 Session。
- 流式阶段使用独立的短生命周期 Session。

设计原则：

**长连接不能长期占用不必要的数据库资源。**

#### 10.5.4 StreamContext 身份上下文

项目通过不可变的数据结构传递身份信息：

```python
@dataclass(frozen=True)
class StreamContext:
    tenant_id: UUID
    user_id: UUID
    run_id: UUID
```

它只包含：

| 字段      | 含义              |
| --------- | ----------------- |
| tenant_id | 租户 ID           |
| user_id   | Run 发起人 ID     |
| run_id    | 当前订阅的 Run ID |

认证阶段负责：

1. 验证用户 Token。
2. 检查用户权限。
3. 验证 Run 是否属于当前租户和用户。
4. 构造 StreamContext。
5. 关闭认证阶段的数据库 Session。

后续 SSE 生成器只使用这个轻量级上下文。

这样可以避免长期持有 ORM 对象或数据库 Session。

#### 10.5.5 SSE HTTP 接口与 StreamingResponse

项目接口：

```text
GET /api/v1/agent/runs/{run_id}/events/stream
```

支持：

```text
?after_seq=10
```

路由通过 FastAPI 的 `StreamingResponse` 返回异步生成器：

```python
return StreamingResponse(
    stream,
    media_type="text/event-stream",
    headers={
        "Cache-Control": "no-cache",
        "X-Accel-Buffering": "no",
        "Connection": "keep-alive",
    },
)
```

关键配置：

| 配置                    | 作用                     |
| ----------------------- | ------------------------ |
| StreamingResponse       | 持续消费异步生成器       |
| text/event-stream       | 声明 SSE 响应类型        |
| Cache-Control: no-cache | 禁止缓存响应             |
| X-Accel-Buffering: no   | 避免 Nginx 缓冲 SSE 数据 |
| Connection: keep-alive  | 表达保持连接的意图       |

特别注意：

如果反向代理缓冲响应，服务端虽然已经生成事件，浏览器也可能无法及时收到。

因此 SSE 部署时必须关注代理层的缓冲行为。

#### 10.5.6 SSE Frame 数据格式

一条标准 SSE 消息：

```text
id: 3
event: run_event
data: {"run_id":"...","seq":3,"event_type":"step_started"}
```

SSE 字段：

| 字段  | 作用                    |
| ----- | ----------------------- |
| id    | 事件 ID，可用于断点恢复 |
| event | 事件名称                |
| data  | 事件数据                |
| 空行  | 结束当前 SSE 消息       |

项目使用数据库事件的 `seq` 作为 SSE 的 `id`：

```python
return (
    f"id: {event.seq}\n"
    f"event: run_event\n"
    f"data: {data}\n\n"
)
```

这样数据库事件序号与 SSE 协议中的事件 ID 保持一致。

#### 10.5.7 ORM 事件转换为 SSE 数据

项目中的 `format_event()` 显式构造 JSON Payload：

```python
payload = {
    "run_id": str(event.run_id),
    "seq": event.seq,
    "event_type": event.event_type,
    "status": event.status,
    "attempt": event.attempt,
    "error": event.error,
    "step_id": str(event.step_id) if event.step_id else None,
    "step_name": event.step_name,
    "tool_id": str(event.tool_id) if event.tool_id else None,
    "tool_name": event.tool_name,
    "success": event.success,
    "error_type": event.error_type,
    "created_at": event.created_at.isoformat(),
}
```

随后：

```python
data = json.dumps(
    payload,
    ensure_ascii=False,
    separators=(",", ":"),
)
```

显式转换有三个好处：

1. 控制 SSE 对外暴露的数据字段。
2. 避免直接序列化 ORM 对象。
3. 将 UUID、datetime 转换为 JSON 可处理的类型。

不要把数据库 ORM 对象直接交给长期运行的流式响应。

#### 10.5.8 数据库轮询与事件读取

项目配置：

```python
POLL_INTERVAL = 0.5
HEARTBEAT_INTERVAL = 15.0
BATCH_SIZE = 100
```

含义：

| 配置               | 含义                   |
| ------------------ | ---------------------- |
| POLL_INTERVAL      | 无事件时的轮询间隔     |
| HEARTBEAT_INTERVAL | 心跳发送间隔           |
| BATCH_SIZE         | 单批最多读取的事件数量 |

SSE 服务通过数据库轮询发现新事件：

```python
events = await run_event_service.list_run_events(
    db,
    context.run_id,
    after_seq=last_seq,
    limit=batch_size,
)
```

事件查询必须满足：

```sql
WHERE run_id = :run_id
  AND seq > :after_seq
ORDER BY seq
LIMIT :batch_size
```

例如，客户端已经收到 seq=3：

```text
1  queued
2  running
3  step_started
4  tool_started
5  tool_completed
```

服务端下一次查询：

```python
after_seq = 3
```

只返回：

```text
4  tool_started
5  tool_completed
```

因此，`last_seq` 表示当前连接已经交付的最后一个事件序号。

#### 10.5.9 短生命周期 Session

项目每一轮轮询都使用独立 Session：

```python
async with factory() as db:
    events = await run_event_service.list_run_events(
        db,
        context.run_id,
        after_seq=last_seq,
        limit=batch_size,
    )

    packed = [
        (format_event(event), event.seq)
        for event in events
    ]

    run = await agent_run_service.get_run(
        db,
        context.tenant_id,
        context.user_id,
        context.run_id,
    )

    status = run.status if run is not None else None
```

离开 `async with` 后：

```python
for frame, seq in packed:
    yield frame
    last_seq = seq
```

此时数据库 Session 已关闭。

完整流程：

```text
创建 Session
    |
    v
查询 RunEvent
    |
    v
查询 Run 状态
    |
    v
转换为普通字符串
    |
    v
关闭 Session
    |
    v
yield SSE Frame
    |
    v
等待下一轮
```

核心原则：

**只在数据库查询和数据转换阶段使用 Session，发送网络数据时释放 Session。**

#### 10.5.10 Last-Event-ID 断点恢复

SSE 协议支持通过 `Last-Event-ID` 表示客户端最后接收到的事件 ID。

项目同时支持：

- `Last-Event-ID` 请求头。
- `after_seq` 查询参数。

项目的优先级：

```python
def _resolve_start_seq(
    last_event_id: str | None,
    after_seq: int,
) -> int:
    if last_event_id is None:
        return after_seq

    if re.fullmatch(r"[0-9]+", last_event_id) is None:
        raise HTTPException(
            status_code=400,
            detail="Last-Event-ID 必须为非负整数",
        )

    return int(last_event_id)
```

规则：

| Last-Event-ID | after_seq | 最终使用 |
| ------------- | --------: | -------: |
| 不存在        |         5 |        5 |
| 8             |         5 |        8 |
| 非法字符串    |         5 | HTTP 400 |

恢复流程：

```text
客户端最后收到 seq=8
       |
       v
连接断开
       |
       v
重新建立 SSE 连接
       |
       v
Last-Event-ID: 8
       |
       v
服务端查询 seq > 8
       |
       v
继续发送后续事件
```

注意：

这里的游标语义是从指定序号之后开始读取，而不是重新发送指定序号本身。

#### 10.5.11 Run 终态判断

项目定义三种终态：

```python
TERMINAL_STATUSES = frozenset({
    AgentRunStatus.COMPLETED,
    AgentRunStatus.FAILED,
    AgentRunStatus.CANCELLED,
})
```

Run 进入终态后，Agent 本次执行已经结束。

但是：

**Run 进入终态不等于所有事件都已经发送完毕。**

例如：

```text
seq=1 queued
seq=2 running
seq=3 step_started
seq=4 status_changed completed
seq=5 tool_completed
```

如果本次查询的批次大小限制导致只取到前四条，立即关闭连接就会遗漏 seq=5。

因此必须执行终态排空。

#### 10.5.12 终态 Drain 机制

项目通过 `_drain_events()` 排空剩余事件：

```python
async def _drain_events(
    context,
    after_seq,
    factory,
    batch_size,
    is_disconnected,
):
    cursor = after_seq

    while True:
        if await is_disconnected():
            return

        async with factory() as db:
            events = await run_event_service.list_run_events(
                db,
                context.run_id,
                after_seq=cursor,
                limit=batch_size,
            )

            packed = [
                (format_event(event), event.seq)
                for event in events
            ]

        for frame, seq in packed:
            yield frame
            cursor = seq

        if len(packed) < batch_size:
            return
```

执行过程：

1. 检查客户端是否断开。
2. 创建短 Session。
3. 查询下一批事件。
4. 转换为 SSE Frame。
5. 关闭 Session。
6. 发送事件并推进 cursor。
7. 如果本批数量不足 batch_size，结束排空。
8. 否则继续查询下一批。

主循环在确认 Run 进入终态后调用：

```python
if status in TERMINAL_STATUSES:
    async for frame in _drain_events(
        context,
        last_seq,
        factory,
        batch_size,
        is_disconnected,
    ):
        yield frame

    return
```

因此连接结束的条件不是单纯看到 completed 事件，而是 Run 已进入终态，并且剩余事件已经排空。

#### 10.5.13 SSE 心跳机制

项目定义：

```python
HEARTBEAT_FRAME = ": heartbeat\n\n"
```

SSE 中以冒号开头的内容是注释，不属于业务事件。

发送逻辑：

```python
if now - last_emit >= heartbeat_interval:
    yield HEARTBEAT_FRAME
    last_emit = now
    continue
```

心跳作用：

- 保持连接活跃。
- 避免部分代理或网络设备因长时间无数据而关闭连接。
- 不产生新的 RunEvent。
- 不推进 last_seq。
- 不改变 Run 业务状态。

心跳和业务事件必须严格区分。

#### 10.5.14 客户端断开与 Run 取消

项目通过：

```python
request.is_disconnected
```

检查客户端连接状态。

路由将其传递给：

```python
stream_run_events(
    context,
    after_seq=start_seq,
    is_disconnected=request.is_disconnected,
    session_factory=...,
)
```

服务端在轮询和 drain 阶段都检查客户端是否断开。

这里必须区分两个概念：

| 操作       | 含义                |
| ---------- | ------------------- |
| 断开 SSE   | 停止事件订阅        |
| Cancel Run | 取消后台 Agent 执行 |

断开 SSE 不会自动取消 Agent Run。

后台 Agent 可以在浏览器断开后继续执行，后续重新订阅时再从数据库恢复事件。

真正取消任务必须调用独立的 Run Cancel API。

#### 10.5.15 SSE 服务端完整生命周期

```mermaid
flowchart TD
    A[浏览器请求 SSE] --> B[认证与权限检查]
    B --> C[验证 Run 归属]
    C --> D[构造 StreamContext]
    D --> E[关闭认证 Session]
    E --> F[解析恢复游标]
    F --> G[StreamingResponse]
    G --> H[检查客户端断开]
    H --> I[短 Session 查询事件和 Run 状态]
    I --> J[格式化 SSE Frame]
    J --> K[关闭 Session]
    K --> L[发送事件]
    L --> M{Run 是否终态}
    M -->|否| N{是否需要心跳}
    N -->|是| O[发送心跳]
    N -->|否| P[等待下一轮轮询]
    O --> P
    P --> H
    M -->|是| Q[Drain 剩余事件]
    Q --> R[关闭 SSE 流]
```

#### 10.5.16 本节核心知识总结

| 关键机制           | 解决的问题                   |
| ------------------ | ---------------------------- |
| 独立 SSE Router    | 避免长期持有普通请求 Session |
| StreamContext      | 分离认证阶段和流式阶段       |
| StreamingResponse  | 持续输出事件                 |
| format_event       | 将 ORM 事件转换为 SSE Frame  |
| seq                | 保证事件顺序和恢复位置       |
| Last-Event-ID      | 支持断线恢复                 |
| 短生命周期 Session | 控制数据库连接资源           |
| BATCH_SIZE         | 控制单次查询规模             |
| HEARTBEAT_INTERVAL | 保持连接活跃                 |
| Drain              | 避免终态时遗漏事件           |
| is_disconnected    | 及时停止无用订阅             |

#### 10.5.17 面试表达

**问题：企业级 Agent 系统如何实现 SSE 实时事件推送？**

可以这样回答：

在我们的企业级售后工单 Agent 项目中，Agent 执行期间会将 Run、Step 和 Tool 事件统一持久化到 RunEvent 表。

SSE 服务端通过 FastAPI StreamingResponse 建立 HTTP 流，独立轮询数据库中指定 Run 的新事件，并按照 seq 顺序转换为 SSE Frame 推送给浏览器。

为了支持断线恢复，我们使用 Last-Event-ID 作为恢复游标；为了避免长连接占用数据库资源，认证阶段和每轮事件查询都使用短生命周期 Session；同时通过心跳维持连接活跃，并在 Run 进入终态后执行 Drain，确保剩余事件全部发送。

另外，SSE 连接生命周期与 Agent Run 执行生命周期相互独立，客户端断开订阅不会自动取消后台任务。

### 10.6 SSE 客户端与可靠性

#### 10.6.1 SSE 客户端的整体架构

SSE 服务端负责持续推送 RunEvent，客户端负责接收、解析、校验和分发事件。

客户端不能简单地把服务端返回的字节流直接当作 JSON 处理，因为 SSE 是一种基于文本的流式协议。

客户端需要完成以下工作：

1. 建立 HTTP SSE 连接。
2. 持续读取响应字节流。
3. 将字节增量解码为文本。
4. 按 SSE 协议解析文本。
5. 将完整 SSE Message 转换为业务事件。
6. 校验事件结构和所属 Run。
7. 将合法事件交给上层业务。
8. 连接异常时根据策略决定是否重连。
9. 组件卸载或主动关闭时释放资源。

整体架构：

```mermaid
flowchart TD
    A["SSE Server"] --> B["Fetch"]
    B --> C["ReadableStream"]
    C --> D["TextDecoder"]
    D --> E["SSE Parser"]
    E --> F["SSE Message"]
    F --> G["JSON Parse"]
    G --> H["Runtime Validation"]
    H --> I["Run ID Validation"]
    I --> J["onEvent"]
    B --> K["Reconnect Manager"]
    K --> B
    L["AbortController"] --> B
    L --> K
```

客户端可以从职责上划分为三个部分：

| 模块              | 核心职责                                 |
| ----------------- | ---------------------------------------- |
| SSE Parser        | 将文本解析为符合 SSE 协议的 Message      |
| Stream Client     | 管理连接、读取数据、解析事件、校验和分发 |
| Reconnect Manager | 处理连接失败、退避、重试和重试上限       |

这三个部分需要保持职责清晰。

Parser 不应该决定是否重连，重连管理器也不应该负责解析 SSE 的 data 字段。

#### 10.6.2 ReadableStream 与增量读取

使用 Fetch 建立 SSE 连接：

```ts
const response = await fetch(url, {
  method: 'GET',
  headers: {
    Accept: 'text/event-stream',
  },
  signal: abortController.signal,
})
```

响应体是一个 ReadableStream：

```ts
const reader = response.body?.getReader()
```

通过 `reader.read()` 持续读取数据：

```ts
while (true) {
  const { value, done } = await reader.read()

  if (done) {
    break
  }

  // 处理当前数据块
}
```

这里有一个重要问题：

**一次 read() 不一定对应一个完整的 SSE Message。**

例如服务端发送：

```text
id: 1
event: run_event
data: {"status":"running"}
```

客户端可能收到：

```text
第一个 chunk:
id: 1
event:

第二个 chunk:
 run_event
data: {"status":"running"}
```

也可能一个 chunk 中包含多个事件。

因此不能假设一个 chunk 就是一条完整消息。

客户端必须维护缓冲区，等待完整的 SSE 消息边界出现。

#### 10.6.3 TextDecoder 增量解码

ReadableStream 返回的是 Uint8Array，而不是 JavaScript 字符串。

需要使用 TextDecoder 将字节转换成文本：

```ts
const decoder = new TextDecoder('utf-8')

while (true) {
  const { value, done } = await reader.read()

  if (done) {
    break
  }

  const text = decoder.decode(value, {
    stream: true,
  })

  parser.push(text)
}
```

这里的 `stream: true` 非常重要。

因为 UTF-8 字符可能由多个字节组成。

例如一个中文字符可能跨越两个 chunk：

```text
Chunk 1：字符的前几个字节
Chunk 2：字符剩余的字节
```

如果每次都独立解码，可能出现乱码或解码错误。

使用 `stream: true` 后，TextDecoder 会保留尚未完成的字符字节，等待后续数据。

当整个流结束时，需要执行最后一次 flush：

```ts
const remaining = decoder.decode()

parser.push(remaining)
parser.finish()
```

这样可以处理解码器内部尚未输出的内容。

需要区分：

- `TextDecoder` 解决的是字节到文本的增量解码。
- `SSE Parser` 解决的是文本到 SSE Message 的协议解析。

二者不是同一个职责。

#### 10.6.4 SSE Parser 增量解析

SSE Parser 的核心任务是：

**将任意分块到达的文本，解析成完整的 SSE Message。**

SSE 协议使用空行作为一条消息的结束标志。

例如：

```text
id: 12
event: run_event
data: {"status":"running"}
```

Parser 需要识别以下字段：

| 字段  | 含义                     |
| ----- | ------------------------ |
| data  | 消息数据                 |
| event | 事件类型                 |
| id    | 事件 ID                  |
| retry | 服务端建议的重连等待时间 |

Parser 需要支持多种换行符：

- LF：`\n`
- CRLF：`\r\n`
- CR：`\r`

不能只支持 LF。

特别需要注意 CRLF 跨 chunk 的情况：

```text
Chunk 1 末尾：\r
Chunk 2 开头：\n
```

这两个字符共同构成一个 CRLF 换行符。

如果 Parser 在第一个 chunk 结束时已经消费了 CR，就必须记录待处理状态，避免第二个 chunk 开头的 LF 被误认为额外的空行。

Parser 还需要处理以下情况：

**1. 多行 data**

```text
data: first line
data: second line
```

最终 data 应当是：

```text
first line
second line
```

多个 data 字段之间使用换行符连接。

**2. 注释与心跳**

```text
: heartbeat
```

以冒号开头的行属于注释，不应该作为业务事件交给上层。

**3. id 继承**

SSE 规范允许后续消息继承此前有效的事件 ID。

客户端需要正确处理：

- 新的 id 字段。
- 空 id 对继承状态的重置。
- 含有 NUL 字符的非法 id。
- 没有显式 id 的后续消息。

**4. 空 data 与没有 data 的区别**

不能简单地将空字符串等同于没有 data 字段。

Parser 必须保留这两种情况的语义差异。

**5. retry 字段**

Parser 可以识别 SSE 的 retry 字段，并解析合法的数字形式。

但需要注意：

项目虽然支持解析该字段，实际重连策略主要由客户端自己的退避逻辑和服务端 HTTP Retry-After 响应头控制。

不能把 Parser 解析 retry 字段等同于客户端已经采用该字段控制重连。

#### 10.6.5 SSE Message 与业务事件校验

Parser 输出的是 SSE Message，而不是已经可信的业务事件。

例如：

```ts
interface SSEMessage {
  id: string
  event: string
  data: string
}
```

接下来需要解析 JSON：

```ts
const payload = JSON.parse(message.data)
```

但是 JSON.parse 成功，不代表业务数据合法。

例如：

```json
{
  "run_id": "run-123",
  "seq": "not-a-number",
  "event_type": "status_changed"
}
```

这段 JSON 语法正确，但业务结构可能不符合要求。

因此需要运行时校验：

```ts
function validateRunEvent(
  value: unknown,
): RunEvent | null {
  // 校验对象结构
  // 校验字段类型
  // 校验事件类型
  // 校验必要字段
  // 不合法则拒绝
}
```

需要重点校验：

- `run_id` 是否为合法字符串。
- `seq` 是否为合法序号。
- `event_type` 是否属于允许的事件类型。
- `status` 是否符合允许的状态值。
- `attempt` 是否符合要求。
- Tool 和 Step 事件的字段是否符合各自结构。
- `success` 是否为 Boolean 或允许的 null。
- 不同事件类型的 `error` 等字段是否符合约束。

还需要进行 Run ID 隔离：

```ts
if (event.run_id !== expectedRunId) {
  return
}
```

避免将其他 Run 的事件错误地分发给当前订阅者。

整体处理流程：

```mermaid
flowchart TD
    A["SSE Message"] --> B["JSON.parse"]
    B --> C{"JSON 合法？"}
    C -- 否 --> X["拒绝事件"]
    C -- 是 --> D["Runtime Validation"]
    D --> E{"结构合法？"}
    E -- 否 --> X
    E -- 是 --> F{"run_id 匹配？"}
    F -- 否 --> X
    F -- 是 --> G["onEvent(event)"]
```

这里的核心原则是：

**协议解析成功，不代表业务事件可信。**

#### 10.6.6 Parser 游标与业务恢复游标

项目中需要区分两种游标：

| 游标               | 含义                                   |
| ------------------ | -------------------------------------- |
| Parser lastEventId | SSE 协议层最近解析到的事件 ID          |
| restoreCursor      | 客户端已经成功接收并交付的业务事件游标 |

两者不能混为一谈。

假设客户端收到：

```text
id: 100
data: {"invalid": true}
```

Parser 可能已经识别了事件 ID 100。

但如果业务事件校验失败，就不能认为客户端已经成功处理了事件 100。

项目采用的恢复游标推进原则：

1. 收到完整 SSE Message。
2. 解析 JSON。
3. 完成运行时结构校验。
4. 校验 Run ID。
5. 成功调用 `onEvent`。
6. 最后推进 `restoreCursor`。

也就是说：

**只有合法事件成功交付给上层业务后，才允许推进业务恢复游标。**

这样可以避免因解析失败或业务校验失败而跳过尚未成功交付的事件。

#### 10.6.7 自动重连与指数退避

SSE 连接可能因为多种原因中断：

- 网络短暂断开。
- 服务端重启。
- 代理服务器关闭连接。
- 请求超时。
- 浏览器网络状态变化。
- 服务端返回可重试的 HTTP 错误。

因此客户端需要具备自动重连能力。

但是不能在连接失败后立即无限重试。

否则可能造成：

- 服务端瞬间承受大量请求。
- 数据库轮询压力增加。
- 网络抖动时产生重连风暴。
- 多个客户端同时重试，形成集中请求。

通常采用指数退避策略。

基本公式：

[
delay_n = \min(base \times 2^n,\ maxDelay)
]

例如：

```text
第 1 次：500ms
第 2 次：1000ms
第 3 次：2000ms
第 4 次：4000ms
第 5 次：8000ms
```

达到最大等待时间后，不再继续增长。

项目采用的主要参数：

| 参数             |        值 |
| ---------------- | --------: |
| 基础等待时间     |     500ms |
| 指数退避上限     |     15 秒 |
| 随机抖动范围     | 80%～120% |
| 最大连续失败次数 |      5 次 |
| 最大累计重试次数 |      8 次 |
| 稳定连接时间     |     10 秒 |

随机抖动：

```ts
const jitter = 0.8 + Math.random() * 0.4

const delay = baseDelay * jitter
```

随机抖动可以避免大量客户端在同一时间集中重连。

**连续失败次数与累计重试次数的区别：**

- 连续失败次数：表示最近连续失败的次数。
- 累计重试次数：表示整个订阅生命周期内已经发生的重试次数。

连接稳定运行达到 10 秒后，可以重置连续失败次数。

但是累计重试次数不应因此自动清零，否则可能绕过整体重试上限。

#### 10.6.8 HTTP 错误分类与 Retry-After

并不是所有 HTTP 错误都应该重试。

不同错误需要不同处理方式：

| HTTP 状态码 | 处理策略                       |
| ----------- | ------------------------------ |
| 401         | 交给认证层处理，不直接无限重试 |
| 403         | 权限不足，不重试               |
| 404         | Run 不存在或资源不存在，不重试 |
| 429         | 限流，根据 Retry-After 等待    |
| 5xx         | 服务端暂时异常，可以重试       |
| 网络异常    | 根据退避策略重试               |

其中 429 需要重点关注。

服务端可能返回：

```http
HTTP/1.1 429 Too Many Requests
Retry-After: 5
```

表示客户端至少应该等待 5 秒后再重试。

Retry-After 可能有两种格式：

**1. 秒数**

```http
Retry-After: 5
```

表示等待 5 秒。

**2. HTTP 日期**

```http
Retry-After: Sun, 06 Dec 2026 12:00:00 GMT
```

表示在指定时间之后再重试。

客户端需要正确解析两种格式。

项目采用的 Retry-After 等待范围：

| 参数         |    值 |
| ------------ | ----: |
| 最小等待时间 | 250ms |
| 最大等待时间 | 15 秒 |

Retry-After 和指数退避的职责不同：

- 指数退避是客户端自己计算等待时间。
- Retry-After 是服务端通过响应头给出的等待建议。

客户端需要结合服务端建议和自身等待上限执行重试。

#### 10.6.9 连接成功不代表 Run 已经结束

这是 SSE 客户端非常容易忽略的一个问题。

假设：

```text
1. 客户端连接成功。
2. 收到 Run 的 running 事件。
3. 网络连接意外断开。
4. 服务端没有发送 completed 事件。
```

此时不能认为 Run 已经结束。

因为：

**SSE 连接的结束不等于 Agent Run 生命周期的结束。**

只有观察到明确的业务终态事件，才能确定 Run 已进入终态。

项目的终态包括：

- completed
- failed
- cancelled

如果连接意外结束，但没有观察到终态，就应该视为连接异常，进入重连流程。

反过来，如果已经收到终态事件，就不应该因为流正常结束而继续重连。

必须区分：

| 状态           | 含义                        |
| -------------- | --------------------------- |
| SSE 连接状态   | 当前客户端连接是否正常      |
| Agent Run 状态 | 后台 Agent 执行到了哪个阶段 |

二者是不同的状态体系。

#### 10.6.10 AbortController 与订阅取消

浏览器使用 AbortController 取消 Fetch 请求：

```ts
const controller = new AbortController()

fetch(url, {
  signal: controller.signal,
})
```

主动取消：

```ts
controller.abort()
```

这样可以终止当前浏览器侧 SSE 请求。

但必须明确：

**取消 SSE 订阅，不等于取消后台 Agent Run。**

例如：

```text
用户关闭页面
    ↓
AbortController.abort()
    ↓
浏览器停止接收 SSE
    ↓
服务端检测到客户端断开
    ↓
后台 Agent Run 继续执行
```

如果用户真正想取消 Agent Run，需要调用独立的 Run 取消 API。

因此：

| 操作                    | 作用                    |
| ----------------------- | ----------------------- |
| AbortController.abort() | 取消当前 HTTP 请求      |
| reader.cancel()         | 取消当前流读取          |
| Run Cancel API          | 请求取消后台 Agent 执行 |

这三个操作不能混淆。

#### 10.6.11 close() 幂等与资源生命周期

SSE Client 可能在多个地方触发关闭：

- React 组件卸载。
- 用户主动取消订阅。
- 外部 AbortSignal 触发。
- 连接发生不可恢复错误。
- 重连管理器决定停止重试。

因此 `close()` 必须是幂等的。

幂等意味着：

```ts
client.close()
client.close()
client.close()
```

重复调用不会造成额外副作用，也不会抛出不应该出现的资源释放错误。

典型结构：

```ts
function close() {
  if (closed) {
    return
  }

  closed = true

  abortController.abort()
}
```

实际实现还需要考虑：

- 当前 Fetch 请求。
- 当前 ReadableStream Reader。
- 正在等待的重试定时器。
- 正在执行的重连任务。
- Parser 内部缓冲区。

不能只关闭 HTTP 请求，却让重试等待继续运行。

#### 10.6.12 Reader 资源释放

通过：

```ts
const reader = response.body?.getReader()
```

获取 Reader 后，需要正确释放资源。

常见操作：

```ts
await reader.cancel()
reader.releaseLock()
```

二者职责不同：

| 方法          | 作用                 |
| ------------- | -------------------- |
| cancel()      | 请求取消流的读取     |
| releaseLock() | 释放 Reader 对流的锁 |

需要特别注意：

- `cancel()` 可能返回 Promise。
- `releaseLock()` 不应在仍有未完成读取操作时随意调用。
- 资源清理需要放在适当的 `finally` 生命周期中。
- 已经关闭的 Reader 需要避免重复执行不安全的操作。

典型结构：

```ts
let reader: ReadableStreamDefaultReader<Uint8Array> | null = null

try {
  reader = response.body?.getReader() ?? null

  if (!reader) {
    throw new Error('Response body is unavailable')
  }

  while (true) {
    const { value, done } = await reader.read()

    if (done) {
      break
    }

    // 增量解码和解析
  }
} finally {
  if (reader) {
    try {
      await reader.cancel()
    } catch {
      // 流可能已经结束或取消
    }

    try {
      reader.releaseLock()
    } catch {
      // Reader 可能已经释放
    }
  }
}
```

这段代码用于说明资源释放原则，实际项目需要结合正常结束、Abort 和 Reader 当前状态进行处理。

#### 10.6.13 可取消的重试等待

重连等待也属于订阅生命周期的一部分。

假设客户端已经决定等待 8 秒后重连：

```text
连接失败
    ↓
等待 8 秒
    ↓
重新建立连接
```

如果用户在等待的第 2 秒关闭页面，就不应该继续等待剩余 6 秒后再发起请求。

因此重试等待必须支持取消。

可以使用 AbortSignal：

```ts
function wait(
  ms: number,
  signal: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException(
        'Aborted',
        'AbortError',
      ))
      return
    }

    const timer = setTimeout(() => {
      cleanup()
      resolve()
    }, ms)

    const onAbort = () => {
      clearTimeout(timer)
      cleanup()

      reject(new DOMException(
        'Aborted',
        'AbortError',
      ))
    }

    const cleanup = () => {
      signal.removeEventListener('abort', onAbort)
    }

    signal.addEventListener('abort', onAbort, {
      once: true,
    })
  })
}
```

核心要求：

1. 等待开始前检查是否已经取消。
2. 等待过程中监听 AbortSignal。
3. 取消时清理定时器。
4. 移除事件监听。
5. 取消后不能再发起下一次连接。

这样才能保证整个订阅生命周期真正可控。

#### 10.6.14 SSE 连接状态机

客户端需要明确自己的连接状态，而不是只维护一个简单的 `connected` 布尔值。

例如：

```mermaid
stateDiagram-v2
    [*] --> Connecting

    Connecting --> Connected: HTTP连接成功
    Connecting --> WaitingRetry: 可重试错误
    Connecting --> Failed: 不可重试错误

    Connected --> WaitingRetry: 意外断开
    Connected --> Completed: 收到completed
    Connected --> Failed: 收到failed
    Connected --> Cancelled: 收到cancelled

    WaitingRetry --> Connecting: 等待结束
    WaitingRetry --> Closed: 主动关闭

    Connecting --> Closed: 主动关闭
    Connected --> Closed: 主动关闭

    Completed --> Closed
    Failed --> Closed
    Cancelled --> Closed
```

可以将状态划分为：

| 状态          | 含义             |
| ------------- | ---------------- |
| connecting    | 正在建立连接     |
| connected     | SSE 连接正常     |
| waiting_retry | 正在等待重连     |
| completed     | Run 已完成       |
| failed        | Run 执行失败     |
| cancelled     | Run 已取消       |
| closed        | 客户端订阅已关闭 |

需要注意，实际实现中可以根据项目需求合并或细化状态，但必须保证语义明确。

#### 10.6.15 连接状态与 Run 业务状态分离

这是整个 SSE 客户端设计最重要的原则之一。

例如：

```text
SSE:
connected → waiting_retry → connected

Run:
queued → running → completed
```

SSE 连接可以反复断开和恢复，但 Run 可能始终处于 running。

因此不能用连接状态直接覆盖 Run 状态。

正确设计应该分别管理：

```ts
interface SSEConnectionState {
  status:
    | 'connecting'
    | 'connected'
    | 'waiting_retry'
    | 'closed'
}

interface AgentRunState {
  status:
    | 'queued'
    | 'running'
    | 'completed'
    | 'failed'
    | 'cancelled'
}
```

二者之间通过 RunEvent 建立联系，但不能合并成一个状态字段。

#### 10.6.16 SSE 客户端完整工作流程

```mermaid
flowchart TD
    A["创建 SSE Client"] --> B["建立 Fetch 连接"]
    B --> C{"HTTP 是否成功？"}

    C -- 否 --> D{"是否可重试？"}
    D -- 否 --> E["结束并报告错误"]
    D -- 是 --> F["计算退避时间"]
    F --> G["可取消等待"]
    G --> B

    C -- 是 --> H["获取 ReadableStream"]
    H --> I["reader.read"]
    I --> J["TextDecoder"]
    J --> K["SSE Parser"]
    K --> L["JSON 解析"]
    L --> M["运行时校验"]
    M --> N{"Run ID 匹配？"}

    N -- 否 --> I
    N -- 是 --> O["调用 onEvent"]
    O --> P["推进 restoreCursor"]
    P --> Q{"是否收到终态？"}

    Q -- 是 --> R["正常结束"]
    Q -- 否 --> I

    I --> S{"流意外结束？"}
    S -- 是 --> F
    S -- 否 --> R
```

这个流程体现了客户端的完整职责：

- 连接管理。
- 增量读取。
- 协议解析。
- 业务校验。
- 游标恢复。
- 异常重连。
- 资源释放。

#### 10.6.17 企业级 SSE 客户端测试重点

SSE 客户端测试不能只测试正常连接。

需要覆盖协议、网络、业务和资源生命周期。

| 测试类别    | 重点场景                     |
| ----------- | ---------------------------- |
| 增量读取    | 一个事件跨多个 chunk         |
| UTF-8       | 中文字符跨 chunk             |
| SSE 协议    | LF、CRLF、CR                 |
| CRLF 边界   | CR 与 LF 分别位于两个 chunk  |
| 多行数据    | 多个 data 字段               |
| 注释        | 心跳不进入业务事件           |
| ID          | 继承、重置、非法 ID          |
| JSON        | 非法 JSON                    |
| 运行时校验  | 字段类型错误、非法事件类型   |
| Run 隔离    | 其他 Run 的事件被拒绝        |
| 恢复游标    | 只有成功交付后才推进         |
| 重连        | 指数退避、最大次数           |
| 稳定连接    | 稳定 10 秒后重置连续失败次数 |
| HTTP        | 401、403、404、429、5xx      |
| Retry-After | 秒数和 HTTP 日期             |
| 连接结束    | 未收到终态时触发重连         |
| 主动关闭    | AbortController 取消请求     |
| Reader      | cancel 和 releaseLock        |
| 重试等待    | 等待过程中取消               |
| 幂等性      | close 重复调用               |

项目中还需要特别关注测试环境：

- Node.js 版本。
- Vitest。
- jsdom。
- ReadableStream。
- TextDecoder。
- AbortController。

测试环境提供的 Web API 与浏览器真实运行环境可能存在差异，因此需要区分项目逻辑问题和测试运行时兼容问题。

#### 10.6.18 面试总结

面试官问：你们如何实现可靠的 SSE 客户端？

可以这样回答：

我们使用 Fetch 和 ReadableStream 实现 SSE 客户端，通过 TextDecoder 进行 UTF-8 增量解码，再由独立的 SSE Parser 处理跨 chunk 的协议解析。

Parser 支持 LF、CRLF、CR、多行 data、事件 ID 和注释心跳等协议细节。

解析完成后，客户端不会直接信任 JSON，而是进行运行时结构校验和 Run ID 隔离。只有合法事件成功交付给上层业务后，才推进恢复游标。

连接可靠性方面，我们实现了指数退避、随机抖动、最大重试次数、稳定连接后的连续失败计数重置，以及 HTTP 错误分类和 Retry-After 处理。

资源管理方面，通过 AbortController 取消请求，通过 Reader cancel 和 releaseLock 释放流资源，并保证 close 幂等、重试等待可取消。

另外，我们严格区分 SSE 连接状态和 Agent Run 业务状态。客户端断开不代表后台 Run 取消，只有收到明确终态事件才能确认 Run 已结束。

### 10.7 React Run 页面

#### 10.7.1 React Run 页面要解决什么问题？

Run 页面负责将后端 Agent 执行过程转化为可观察、可交互的前端界面。

核心能力：

1. 创建 Run。
2. 展示 Run 状态。
3. 订阅 SSE 实时事件。
4. 展示 Step、Tool 执行时间线。
5. 支持断线恢复。
6. 支持取消、重试等操作。
7. 管理多个 Run 的独立状态。

整体数据流：

```mermaid
flowchart TD
    A[用户提交任务] --> B[创建 Run API]
    B --> C[获取 Run ID]
    C --> D[初始化 Run 页面状态]
    D --> E[SSE 订阅]
    E --> F[接收 RunEvent]
    F --> G[校验事件]
    G --> H[更新对应 Run 时间线]
    H --> I[React 渲染]
    E --> J[连接断开]
    J --> K[重连与游标恢复]
    K --> E
```

#### 10.7.2 前端状态分层

不要把所有状态塞进一个组件。

建议分为三层：

| 层级            | 职责                                        |
| --------------- | ------------------------------------------- |
| Run 状态        | Run ID、业务状态、创建时间、错误信息        |
| Timeline 状态   | RunEvent 列表、seq、Step、Tool              |
| Connection 状态 | connecting、connected、reconnecting、closed |

特别注意：

**连接状态不等于 Run 业务状态。**

SSE 断开不意味着 Agent 执行失败。

#### 10.7.3 多 Run 状态隔离

一个页面可能同时展示多个 Run。

推荐使用 Map：

```ts
type RunStore = Map<string, RunViewState>

interface RunViewState {
  runId: string
  status: RunStatus
  events: RunEvent[]
  connectionStatus: ConnectionStatus
  lastSeq: number
}
```

核心规则：

- 使用 `run_id` 隔离不同 Run。
- 不允许不同 Run 的事件混入同一时间线。
- 每个 Run 独立管理 SSE 订阅。
- 每个 Run 独立维护恢复游标。

#### 10.7.4 RunEvent 状态更新

收到 SSE 事件后：

```ts
function applyRunEvent(
  state: RunViewState,
  event: RunEvent,
): RunViewState {
  if (event.run_id !== state.runId) {
    return state
  }

  if (event.seq <= state.lastSeq) {
    return state
  }

  return {
    ...state,
    events: [...state.events, event],
    lastSeq: event.seq,
  }
}
```

核心原则：

1. 校验 `run_id`。
2. 使用 `seq` 处理重复事件。
3. 保证事件顺序。
4. 只有成功应用事件后才推进游标。

注意：上面是顺序事件到达时的简化实现。如果需要支持乱序事件，应进一步设计缓冲和连续序号推进机制。

#### 10.7.5 React 组件职责

建议组件划分：

```text
RunPage
├── RunList
├── RunDetail
│   ├── RunHeader
│   ├── RunStatus
│   ├── RunTimeline
│   │   ├── StepEventItem
│   │   └── ToolEventItem
│   └── RunActions
└── ConnectionIndicator
```

职责：

| 组件                | 职责               |
| ------------------- | ------------------ |
| RunPage             | 页面组织与状态协调 |
| RunList             | Run 列表           |
| RunDetail           | 单个 Run 详情      |
| RunHeader           | Run 基础信息       |
| RunTimeline         | 事件时间线         |
| StepEventItem       | Step 展示          |
| ToolEventItem       | Tool 展示          |
| RunActions          | 运行操作           |
| ConnectionIndicator | SSE 连接状态       |

#### 10.7.6 SSE 订阅生命周期

React Effect 负责订阅与清理：

```tsx
useEffect(() => {
  const client = createRunEventClient({
    runId,
    afterSeq,
    onEvent: handleEvent,
  })

  client.start()

  return () => {
    client.close()
  }
}, [runId])
```

实际实现还需要处理：

- runId 变化时关闭旧订阅。
- 组件卸载时关闭订阅。
- 避免旧订阅回调更新新 Run。
- 防止重复创建连接。
- 避免 Effect 重执行造成资源泄漏。

**重要：关闭 SSE 只代表取消前端订阅，不代表取消后台 AgentRun。**

#### 10.7.7 防止旧订阅污染新状态

React 页面可能发生订阅竞态：

```text
订阅 Run A
    ↓
切换到 Run B
    ↓
关闭 A，启动 B
    ↓
A 的旧回调迟到
    ↓
错误更新当前页面
```

可以使用 generation 守卫：

```ts
const generations = useRef(
  new Map<string, number>()
)

function nextGeneration(entryId: string) {
  const next =
    (generations.current.get(entryId) ?? 0) + 1

  generations.current.set(entryId, next)

  return next
}
```

每次创建订阅时记录 generation，回调执行前检查是否仍然有效。

```ts
if (
  generations.current.get(entryId) !== generation
) {
  return
}
```

作用：防止旧连接的迟到事件污染当前状态。

#### 10.7.8 创建 Run 与重复提交

前端需要防止重复提交。

推荐：

- 使用同步提交守卫。
- 请求期间禁用提交操作。
- 为一次逻辑创建请求生成稳定的幂等键。
- 网络重试时复用同一个幂等键。
- 用户明确发起新的任务时生成新的幂等键。

注意：

按钮 loading 只是 UI 防护，不能代替服务端幂等机制。

#### 10.7.9 Run 终态处理

终态包括：

- COMPLETED
- FAILED
- CANCELLED

终态事件到达后：

1. 更新 Run 业务状态。
2. 停止不再需要的 SSE 重连。
3. 保留最终时间线。
4. 展示最终结果或错误。
5. 释放订阅资源。

不能仅因为连接断开就认定 Run 已经终止。

#### 10.7.10 React StrictMode 与重复 Effect

开发环境 StrictMode 可能触发 Effect 的额外执行与清理。

因此：

- `close()` 必须幂等。
- 订阅初始化必须可重复执行。
- 旧订阅必须正确释放。
- 不能依赖 Effect 只执行一次。
- 不能通过关闭 StrictMode 掩盖资源管理问题。

#### 10.7.11 测试重点

| 场景         | 验收目标               |
| ------------ | ---------------------- |
| 创建 Run     | 成功展示 Run ID        |
| 连续点击提交 | 不产生意外重复 Run     |
| 多 Run 并行  | 事件相互隔离           |
| 重复事件     | 不重复展示             |
| 旧 seq 事件  | 不覆盖新状态           |
| SSE 断开     | 正确显示重连状态       |
| Run 切换     | 旧订阅被清理           |
| 组件卸载     | 不残留连接             |
| 旧回调迟到   | 不污染新状态           |
| Run 终态     | 停止重连并展示最终状态 |
| StrictMode   | 不产生资源泄漏         |

#### 10.7.12 面试总结

React Run 页面不是简单的 SSE 展示组件，而是一个管理异步任务状态的前端系统。

核心设计包括：

1. Run、Timeline、Connection 三层状态分离。
2. 通过 run_id 隔离多个 Run。
3. 使用 seq 保证事件去重和顺序。
4. 通过 generation 守卫处理旧订阅竞态。
5. 使用 Effect 管理订阅生命周期。
6. 通过幂等键避免重复创建任务。
7. 区分前端连接生命周期和后台任务生命周期。

### 10.8 前后端完整联调

#### 10.8.1 本节目标：验证完整链路

前面几节分别完成了 Run Event、事件持久化、Tool 事件、SSE 服务端、SSE 客户端可靠性和 React Run 页面。

但各模块单独通过测试，不代表系统整体正确。

本节要验证的是：

**用户创建一个 Run 后，后端执行产生的事件能够可靠持久化、通过 SSE 传递到前端、正确更新页面，并且在断线、重连、终态等场景下保持一致。**

#### 10.8.2 完整链路

```mermaid
sequenceDiagram
    participant UI as React 页面
    participant API as Run API
    participant Worker as Agent Worker
    participant DB as Database
    participant SSE as SSE 服务
    participant Client as SSE Client

    UI->>API: 创建 Run（Idempotency-Key）
    API->>DB: 创建 Run
    API-->>UI: 返回 run_id
    UI->>SSE: 订阅 Run 事件
    Worker->>DB: 更新 Run 状态
    Worker->>DB: 持久化 RunEvent
    SSE->>DB: 按 seq 查询事件
    SSE-->>Client: 推送 SSE
    Client->>UI: 校验并交付事件
    UI->>UI: 去重、排序、更新 Timeline
    Worker->>DB: 持久化终态事件
    SSE-->>Client: 推送终态事件
    Client->>UI: 应用终态
    UI->>UI: 展示最终状态
```

每一段都有独立的正确性要求，不能只看页面最终是否显示成功。

#### 10.8.3 创建 Run：幂等与身份关联

验证重点：

- 创建请求携带幂等键。
- 同一个幂等键重发，不应创建重复 Run。
- 创建响应中的 `run_id` 必须成为后续订阅、事件归属和页面状态关联的依据。
- 创建请求在途时，前端必须阻止同一创建操作重复提交。
- 多个不同 Run 可以并行执行，不能因为创建保护而限制整个页面只能存在一个 Run。

需要区分：

| 标识              | 职责                     |
| ----------------- | ------------------------ |
| `idempotency_key` | 防止创建请求重复产生 Run |
| `run_id`          | 标识一次 Run 执行        |
| `seq`             | 标识 Run 内事件顺序      |
| `step_id`         | 标识一个业务 Step        |
| `tool_id`         | 标识一次 Tool 执行       |

#### 10.8.4 事件持久化与 SSE 推送一致性

核心原则：**数据库中的 RunEvent 是事件事实来源，SSE 是传输通道。**

验证以下行为：

1. Worker 产生事件后，事件先成功持久化。
2. SSE 根据 `run_id` 和 `seq` 查询事件。
3. SSE 只发送订阅游标之后的事件。
4. 事件发送后，客户端才能将其视为已接收；业务游标则必须在事件成功应用后推进。
5. 终态不能导致剩余事件被提前丢弃。
6. SSE 连接断开，不应影响后台 Run 的执行。

不要把 SSE 连接状态等同于 Run 执行状态。

#### 10.8.5 前端事件应用与状态一致性

前端至少维护三类独立状态：

| 状态       | 表达内容                                       |
| ---------- | ---------------------------------------------- |
| Run 状态   | queued、running、completed、failed、cancelled  |
| Timeline   | 已应用的 RunEvent                              |
| Connection | connecting、connected、reconnecting、closed 等 |

收到事件时：

- 按 `run_id` 找到对应 Run。
- 按 `seq` 去重和排序。
- 校验事件结构及业务关联。
- 成功应用后推进恢复游标。
- 不允许旧订阅或旧 Run 的迟到事件污染当前状态。

**事件游标不能提前推进。** 如果事件尚未成功校验、交付或应用，重连时就可能跳过它。

#### 10.8.6 断线恢复与终态处理

需要重点验证两种情况。

**情况一：Run 执行期间断线**

```text
前端已应用 seq=5
       |
       v
SSE 连接断开
       |
       v
客户端使用 seq=5 重连
       |
       v
服务端查询 seq > 5 的事件
       |
       v
前端继续更新 Timeline
```

要求：

- 使用已成功应用的最后一个 `seq` 恢复。
- 服务端能够补发断线期间持久化的事件。
- 重复事件不会重复应用。
- 重连失败时按退避策略处理。
- 超过重试上限后，连接状态明确反映失败。

**情况二：Run 已经进入终态**

```text
Worker 持久化终态事件
       |
       v
SSE 排空剩余事件
       |
       v
前端应用终态事件
       |
       v
停止订阅并释放资源
```

要求：

- 不能只收到终态就丢弃前面尚未发送的事件。
- 终态事件必须进入 Timeline。
- 终态之后不应继续无限重连。
- 关闭 SSE 不等于取消 Run。

#### 10.8.7 异常场景验证矩阵

| 场景                 | 预期结果                  |
| -------------------- | ------------------------- |
| 创建请求重复提交     | 不产生重复 Run            |
| 创建请求超时后重发   | 通过幂等键避免重复创建    |
| SSE 连接中断         | 后台 Run 继续执行         |
| SSE 重连             | 从已应用游标恢复          |
| 事件重复推送         | 前端去重                  |
| 事件乱序到达         | 按 seq 处理，不破坏时间线 |
| 收到其他 Run 的事件  | 不污染当前 Run            |
| Run 进入终态         | 正确展示终态并停止订阅    |
| 终态时仍有未发送事件 | 先排空事件再结束          |
| 页面卸载             | 释放订阅和读取资源        |
| 旧订阅迟到事件       | generation 守卫阻止污染   |
| Detail 查询失败      | 不篡改已确认的 Run 终态   |

注意：Detail 查询失败属于详情读取问题，不能反向推翻已经确认的 Run 终态。

#### 10.8.8 联调测试分层

建议按以下层次验收：

| 层次         | 验证内容                                |
| ------------ | --------------------------------------- |
| 后端单元测试 | 状态转换、事件持久化、seq、attempt 守卫 |
| SSE 服务测试 | 游标、认证、断开、心跳、终态排空        |
| 前端单元测试 | Parser、重连、去重、排序、状态更新      |
| API 集成测试 | 创建 Run、查询 Run、订阅事件            |
| 端到端测试   | 创建到终态展示的完整流程                |
| 故障注入测试 | 断线、重复事件、延迟响应、请求失败      |

单元测试通过只能证明局部逻辑正确；端到端测试才能验证模块之间的契约是否一致。

#### 10.8.9 面试表达

如果面试官问：如何设计一个可靠的 Agent Run 实时执行页面？

可以这样回答：

> 我会把 Run 执行状态和事件流分开建模。后端负责 Run 生命周期和事件持久化，事件使用 Run 内单调递增的 seq 保证顺序。SSE 只负责传输，不作为事件事实来源。
>
> 前端按 run_id 隔离状态，使用已成功应用的事件游标进行断线恢复，并通过 seq 去重和排序。订阅生命周期由组件统一管理，利用取消机制和 generation 守卫避免旧连接污染新状态。
>
> 最后通过端到端测试验证创建、执行、事件持久化、SSE 推送、前端应用、断线恢复和终态处理的完整链路。

**本节核心结论：**

可靠的实时 Agent 页面，不是建立一条 SSE 连接就结束了，而是要保证从后端事件事实到前端状态展示的整个链路可恢复、可验证、可控。
