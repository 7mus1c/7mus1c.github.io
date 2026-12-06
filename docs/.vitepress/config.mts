import { defineConfig } from "vitepress";

// https://vitepress.dev/reference/site-config
export default defineConfig({
  title: "李程Lc",
  description: "一个开发者的学习笔记",
  base: "/",
  // VitePress 默认不渲染 mermaid：把 ```mermaid 代码块原样输出为
  // <pre class="mermaid">，交给主题里的 mermaid 在浏览器端绘制。
  // 这里必须放在 markdown.config（最后执行的钩子）里，才能绕过
  // VitePress 自带的 shiki 高亮与代码块 wrapper。
  markdown: {
    config(md) {
      const fence = md.renderer.rules.fence;
      md.renderer.rules.fence = (...args) => {
        const [tokens, idx] = args;
        const token = tokens[idx];
        const lang = token.info.trim().split(/\s+/, 1)[0];
        if (lang !== "mermaid") {
          return fence ? fence(...args) : "";
        }
        return `<div class="mermaid-wrapper"><pre class="mermaid" v-pre>${md.utils.escapeHtml(
          token.content
        )}</pre></div>\n`;
      };
    },
  },
  themeConfig: {
    logo: "https://vitepress.dev/vitepress-logo-mini.svg",
    // https://vitepress.dev/reference/default-theme-config
    nav: [
      {
        text: "前端",
        items: [
          { text: "JS必知", link: "/js/" },
          { text: "CSS必知", link: "/css/" },
          { text: "TypeScript", link: "/typescript/" },
          { text: "Vue", link: "/vue/" },
          { text: "React", link: "/react/" },
          { text: "Node", link: "/node/" },
          { text: "性能优化", link: "/performance/" },
          { text: "工程化", link: "/engineering/" },
          { text: "面试题", link: "/interview/" },
        ],
      },
      {
        text: "计算机基础",
        items: [
          { text: "网络", link: "/network/" },
          { text: "浏览器", link: "/browser/" },
          { text: "算法", link: "/algorithm/" },
        ],
      },
      {
        text: "AI & Python",
        items: [
          { text: "Python", link: "/python/" },
          { text: "AI 基本概念", link: "/ai/" },
          { text: "Agent 入门", link: "/ai/agent" },
          { text: "LLM原理", link: "/ai/agent/LLM" },
          { text: "LLM API", link: "/ai/agent/LLM_API" },
          { text: "RAG原理", link: "/ai/agent/RAG" },
          { text: "Langchain", link: "/ai/agent/langchain" },
          { text: "Langgraph", link: "/ai/agent/langgraph" },
          { text: "Agent测试与评估", link: "/ai/agent/agent_testing_evaluation" },
          { text: "Deep Agents", link: "/ai/agent/deep_agents" },
          { text: "Agent 原理与手写实现", link: "/ai/agent/agent_principle_numbered" },
          { text: "RAG工程深度实践", link: "/ai/agent/RAG_Engineering_Depth" },
          { text: "Python 后端工程化", link: "/ai/agent/python_backend_engineering" },
        ],
      },
    ],

    sidebar: {
      "/network/": [
        { text: "http 上", link: "/network/" },
        { text: "http 下", link: "/network/http2" },
        { text: "http与反向代理", link: "/network/http3" },
      ],
      "/vue/": [
        {
          text: "Vue",
          collapsed: false,
          items: [
            { text: "基础用法", link: "/vue/" },
            { text: "router", link: "/vue/router" },
            { text: "pinia", link: "/vue/pinia" },
            { text: "源码分析", link: "/vue/souerceCode" },
          ],
        },
      ],
      "/react/": [
        {
          text: "React",
          items: [
            { text: "基础用法", link: "/react/" },
            { text: "react-router", link: "/react/router" },
            { text: "redux", link: "/react/redux" },
            { text: "jotai", link: "/react/jotai" },
            { text: "zustand", link: "/react/zustand" },
            { text: "源码分析", link: "/react/sourceCode" },
            { text: "Next", link: "/react/next" },
          ],
        },
      ],
      "/typescript/": [
        {
          text: "TypeScript",
          items: [{ text: "基础用法", link: "/typescript/" }],
        },
        {
          text: "进阶用法",
          collapsed: true,
          items: [{ text: "类型体操", link: "/typescript/type" }],
        },
      ],
      "/node/": [
        {
          text: "Node",
          items: [{ text: "基础用法", link: "/node/" }],
        },
        {
          text: "pnpm",
          items: [{ text: "基础", link: "/node/pnpm/" }],
        },
      ],
      "/performance/": [
        {
          text: "性能优化",
          items: [
            { text: "性能概述", link: "/performance/" },
            {
              text: "衡量前端性能",
              link: "/performance/measurePerformance",
            },
            { text: "代码逻辑", link: "/performance/codeLogic" },
            { text: "Vue", link: "/performance/vue" },
            { text: "React", link: "/performance/react" },
            { text: "资源加载", link: "/performance/recourceLoading" },
            { text: "白屏时间", link: "/performance/whiteScreenTime" },
            { text: "交互体验", link: "/performance/interactiveExperience" },
            { text: "打包策略", link: "/performance/packagingStrategy" },
            { text: "基础设置", link: "/performance/baseSetting" },
          ],
        },
      ],
      "/engineering/": [
        {
          text: "项目工程化",
          items: [
            { text: "webpack", link: "/engineering/webpack" },
            { text: "vite", link: "/engineering/vite" },
            { text: "脚手架", link: "/engineering/cli" },
            { text: "部署", link: "/engineering/deploy" },
            { text: "monorepo", link: "/engineering/monorepo" },
          ],
        },
      ],
      "/algorithm/": [
        {
          text: "算法",
          items: [
            { text: "算法基础", link: "/algorithm/" },
            { text: "栈", link: "/algorithm/stack/" },
            { text: "队列", link: "/algorithm/queue/" },
          ],
        },
      ],
      "/interview/": [
        {
          text: "面试题",
          items: [
            { text: "js", link: "/interview/" },
            { text: "react", link: "/interview/react" },
          ],
        },
      ],
      "/ai/": [
        {
          text: "Ai",
          items: [{ text: "基本概念", link: "/ai/" }],
        },
        {
          text: "Agent",
          items: [
            { text: "Agent", link: "/ai/agent" },
            { text: "LLM原理", link: "/ai/agent/LLM" },
            { text: "LLM API", link: "/ai/agent/LLM_API" },
            { text: "RAG原理", link: "/ai/agent/RAG" },
            { text: "Langchain", link: "/ai/agent/langchain" },
            { text: "Langgraph", link: "/ai/agent/langgraph" },
            { text: "Agent测试与评估", link: "/ai/agent/agent_testing_evaluation" },
            { text: "Deep Agents", link: "/ai/agent/deep_agents" },
            { text: "Agent 原理与手写实现", link: "/ai/agent/agent_principle_numbered" },
            { text: "RAG工程深度实践", link: "/ai/agent/RAG_Engineering_Depth" },
            { text: "Python 后端工程化", link: "/ai/agent/python_backend_engineering" },
            { text: "Agent 实战(一)", link: "/ai/agent/project_practice" },
            { text: "Agent 实战(二)", link: "/ai/agent/project_practice_2" },
          ],
        },
      ],
    },

    socialLinks: [{ icon: "github", link: "https://github.com/7mus1c" }],
  },
});
