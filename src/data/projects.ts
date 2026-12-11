import type { ImageMetadata } from "astro";
import ptbemsDashboard from "@/assets/images/projects/ptbems-dashboard.webp";

export type ProjectLocale = "en" | "zh";

export type LocalizedText = Record<ProjectLocale, string>;

export type ProjectLink = {
  label: LocalizedText;
  href: string;
};

export type Project = {
  id: string;
  title: LocalizedText;
  summary: LocalizedText;
  period: LocalizedText;
  type: LocalizedText;
  cover: ImageMetadata;
  coverAlt: LocalizedText;
  technologies: string[];
  links: ProjectLink[];
};

export const projects: Project[] = [
  {
    id: "ptbems",
    title: {
      en: "Practice Teaching Base Equipment Management System",
      zh: "实践教学基地设备管理系统",
    },
    summary: {
      en: "A full-stack platform for university practice-teaching bases that brings equipment records, borrowing requests and approvals, return and storage, repair and disposal, role-based access, audit logs, and usage statistics into one operational workflow.",
      zh: "面向高校实践教学基地的设备管理平台，将设备台账、借用申请与审批、归还入库、维修报废、角色权限、操作日志与借用统计整合到同一套业务流程中。",
    },
    period: {
      en: "2021.09",
      zh: "2021.09",
    },
    type: {
      en: "Undergraduate Thesis · Software",
      zh: "本科毕业设计 · 软件项目",
    },
    cover: ptbemsDashboard,
    coverAlt: {
      en: "Equipment ledger interface from the Practice Teaching Base Equipment Management System",
      zh: "实践教学基地设备管理系统中的设备台账界面",
    },
    technologies: ["Vue 2", "Element UI", "Spring Boot", "MySQL", "Redis"],
    links: [
      {
        label: {
          en: "code1",
          zh: "code1",
        },
        href: "https://github.com/jdeng1999/ptbems-web",
      },
      {
        label: {
          en: "code2",
          zh: "code2",
        },
        href: "https://github.com/jdeng1999/ptbems-api",
      },
      {
        label: {
          en: "paper",
          zh: "paper",
        },
        href: "https://doi.org/10.5281/zenodo.24582497",
      },
    ],
  },
];
