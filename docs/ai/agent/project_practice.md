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
- @langchain/react。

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
- Agent Streaming Protocol。
- SSE。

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

### 1.6 @langchain/react 的职责

@langchain/react 是 Agent 前端交互 SDK，不是普通 UI 组件库。

核心入口：

- useStream：管理 Agent Thread、消息和流式状态。
- useMessages：获取消息。
- useToolCalls：获取工具调用状态。
- useValues：读取 Agent State。
- Interrupts：处理人工审批和中断恢复。
- Subagents：展示子 Agent 执行状态。
- Checkpoint：支持历史状态查看和相关交互。

项目采用 React + TypeScript 构建完整前端。

FastAPI 需要提供兼容 Agent Streaming Protocol 的后端接口。优先考虑使用 HttpAgentServerAdapter 对接自定义 HTTP 后端；只有标准 HTTP 适配无法满足需求时，才自行实现 AgentServerAdapter。

不能把普通 SSE 文本接口直接当成完整的 Agent Streaming Protocol。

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
3. 基础设施搭建。
4. 用户、认证与权限系统。
5. 售后工单业务系统。
6. Agent 核心系统。
7. LangSmith 集成。
8. RAG 知识库系统。
9. Tools 与 MCP。
10. 高级 Agent 能力。
11. HITL 与可恢复执行。
12. Agent 实时事件系统。
13. 前端工程初始化。
14. @langchain/react 集成。
15. 前后端协议与联调。
16. Agent 执行轨迹控制台。
17. 人工审批与业务管理界面。
18. LangSmith 评估与数据分析。
19. 安全测试与质量优化。
20. 部署与项目交付。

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
| @langchain/react | Agent 对话与流式状态管理 |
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
