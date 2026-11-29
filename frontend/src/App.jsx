import { lazy, Suspense, useState } from "react";
import { BrowserRouter, Routes, Route, Link } from "react-router-dom";
import DemoDashboard from "./DemoDashboard.jsx";

// Public deployments never mount the backend-connected workspace.
const showcase = import.meta.env.MODE === "showcase" || !["localhost", "127.0.0.1", "[::1]", "::1"].includes(window.location.hostname);
const LocalDashboard = showcase ? null : lazy(() => import("./Dashboard.jsx"));

import {
  Rocket,
  GitFork as Github,
  ArrowRight,
  Cloud,
  ShieldCheck,
  Terminal,
  Zap,
  Activity,
  Layers,
  Menu,
  X,
  Globe,
  Code2,
  RefreshCw,
  CheckCircle2,
  ChevronRight,
} from "lucide-react";

const features = [
  {
    icon: Github,
    title: "GitHub Integration",
    description:
      "Connect your GitHub repositories and manage your projects from a single platform.",
  },
  {
    icon: Zap,
    title: "Automated Builds",
    description:
      "Build your applications automatically using isolated build environments.",
  },
  {
    icon: Cloud,
    title: "Cloud Deployment",
    description:
      "Publish your static websites to the cloud with a simple deployment workflow.",
  },
  {
    icon: ShieldCheck,
    title: "Secure Pipeline",
    description:
      "Validate commits with Jenkins and verify build artifacts before publishing.",
  },
  {
    icon: RefreshCw,
    title: "Continuous Deployment",
    description:
      "Automatically redeploy your applications whenever new code is pushed.",
  },
  {
    icon: Activity,
    title: "Real-time Monitoring",
    description:
      "Track build logs, deployment outcomes and backend performance metrics.",
  },
];

const pipeline = [
  { icon: Github, label: "Git Push" },
  { icon: Code2, label: "Build" },
  { icon: ShieldCheck, label: "Verify" },
  { icon: Cloud, label: "Deploy" },
  { icon: Globe, label: "Live" },
];

const steps = [
  {
    number: "01",
    icon: Github,
    title: "Connect Repository",
    description:
      "Connect your GitHub account and import the repository you want to deploy.",
  },
  {
    number: "02",
    icon: Layers,
    title: "Configure Project",
    description:
      "Choose your framework, branch, build command and output directory.",
  },
  {
    number: "03",
    icon: Rocket,
    title: "Launch to Cloud",
    description:
      "Start your deployment and receive a public URL after a successful build.",
  },
];

const technologies = [
  "React",
  "Node.js",
  "PostgreSQL",
  "Docker",
  "Jenkins",
  "GitHub",
  "Express.js",
  "Cloudflare",
  "Vite",
  "REST API",
];

function LandingPage() {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="min-h-screen overflow-hidden bg-[#05070b] text-white">

      {/* NAVIGATION */}
      <header className="fixed top-0 z-50 w-full border-b border-white/10 bg-[#05070b]/80 backdrop-blur-xl">
        <nav className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5">

          <a href="#" className="flex items-center gap-3">
            <div className="rounded-xl border border-cyan-400/30 bg-cyan-400/10 p-2.5">
              <Rocket className="text-cyan-400" size={23} />
            </div>

            <span className="text-2xl font-bold tracking-tight">
              Deploy<span className="text-cyan-400">X</span>
            </span>
          </a>

          <div className="hidden items-center gap-8 text-sm text-gray-400 md:flex">
            <a className="hover:text-cyan-400" href="#features">
              Features
            </a>
            <a className="hover:text-cyan-400" href="#workflow">
              How It Works
            </a>
            <a className="hover:text-cyan-400" href="#technology">
              Technology
            </a>
          </div>

          <a
            href="#get-started"
            className="hidden items-center gap-2 rounded-lg bg-cyan-400 px-5 py-2.5 font-semibold text-black transition hover:bg-cyan-300 md:flex"
          >
            Get Started
            <ArrowRight size={16} />
          </a>

          <button
            className="md:hidden"
            onClick={() => setMenuOpen(!menuOpen)}
            aria-label="Toggle navigation"
            aria-expanded={menuOpen}
          >
            {menuOpen ? <X /> : <Menu />}
          </button>
        </nav>

        {menuOpen && (
          <div className="flex flex-col gap-5 border-t border-white/10 bg-[#080c12] p-6 md:hidden">
            {[
              ["Features", "#features"],
              ["How It Works", "#workflow"],
              ["Technology", "#technology"],
              ["Get Started", "#get-started"],
            ].map(([label, href]) => (
              <a
                key={label}
                href={href}
                onClick={() => setMenuOpen(false)}
                className="text-gray-300 hover:text-cyan-400"
              >
                {label}
              </a>
            ))}
          </div>
        )}
      </header>

      <main>

        {/* HERO SECTION */}
        <section className="relative flex min-h-screen flex-col items-center justify-center px-6 pb-20 pt-40 text-center">

          <div className="hero-grid pointer-events-none absolute inset-0 opacity-40" />

          <div className="pointer-events-none absolute left-1/2 top-40 h-96 w-96 -translate-x-1/2 rounded-full bg-cyan-500/10 blur-[120px]" />

          <div className="relative z-10 mx-auto max-w-5xl">

            <div className="fade-up mb-8 inline-flex items-center gap-2 rounded-full border border-cyan-400/20 bg-cyan-400/5 px-4 py-2 text-sm text-cyan-300">
              <span className="h-2 w-2 animate-pulse rounded-full bg-cyan-400" />
              {showcase ? "Portfolio showcase · Read-only demo" : "Local-first deployment platform"}
            </div>

            <h1 className="fade-up text-5xl font-bold leading-tight tracking-tight sm:text-7xl lg:text-8xl">
              From Code to Cloud.
              <br />
              <span className="bg-gradient-to-r from-cyan-300 via-sky-400 to-blue-500 bg-clip-text text-transparent">
                In Minutes.
              </span>
            </h1>

            <p className="fade-up mx-auto mt-7 max-w-2xl text-lg leading-relaxed text-gray-400">
              Build, deploy and manage your applications with an
              intelligent cloud deployment platform. Focus on your
              code — let DeployX handle the deployment workflow.
            </p>

            <div className="fade-up mt-10 flex flex-col items-center justify-center gap-4 sm:flex-row">

              <a
                href={showcase ? "/dashboard" : "#get-started"}
                className="flex items-center gap-3 rounded-xl bg-cyan-400 px-8 py-4 font-bold text-black shadow-[0_0_30px_rgba(34,211,238,0.2)] transition hover:scale-105 hover:bg-cyan-300"
              >
                <Rocket size={20} />
                {showcase ? "Explore Demo" : "Start Deploying"}
                <ArrowRight size={18} />
              </a>

              <a
                href="#workflow"
                className="flex items-center gap-3 rounded-xl border border-white/15 bg-white/5 px-8 py-4 transition hover:border-cyan-400/40"
              >
                <Terminal size={20} />
                How It Works
              </a>

            </div>

            {/* PIPELINE PREVIEW */}
            <div className="fade-up mx-auto mt-20 max-w-4xl rounded-2xl border border-white/10 bg-[#0a1019]/90 p-6 text-left backdrop-blur-xl">

              <div className="mb-7 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Terminal className="text-cyan-400" />
                  <span className="font-semibold">
                    Deployment Pipeline
                  </span>
                </div>

                <span className="rounded-full border border-cyan-400/20 px-3 py-1 text-xs text-cyan-400">
                  Preview
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-4">

                {pipeline.map(({ icon: Icon, label }, index) => (
                  <div key={label} className="flex items-center gap-4">

                    <div className="flex w-24 flex-col items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4">
                      <Icon size={27} className="text-cyan-400" />
                      <span className="text-xs text-gray-300">
                        {label}
                      </span>
                    </div>

                    {index < pipeline.length - 1 && (
                      <ChevronRight
                        className="hidden text-gray-600 lg:block"
                        size={20}
                      />
                    )}

                  </div>
                ))}
              </div>

              <div className="mt-7 flex items-center gap-2 rounded-lg bg-black/30 p-4 font-mono text-xs text-gray-400">
                <CheckCircle2 size={16} className="shrink-0 text-cyan-400" />
                Example workflow: push → build → verify → deploy
              </div>
            </div>
          </div>
        </section>

        {/* FEATURES */}
        <section
          id="features"
          className="mx-auto max-w-7xl scroll-mt-24 px-6 py-28"
        >
          <div className="mb-14 text-center">
            <p className="mb-4 text-sm font-semibold uppercase tracking-[0.3em] text-cyan-400">
              Powerful Features
            </p>
            <h2 className="text-4xl font-bold md:text-5xl">
              Everything you need to deploy.
            </h2>
            <p className="mt-5 text-gray-400">
              A modern deployment experience designed for developers.
            </p>
          </div>

          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {features.map(({ icon: Icon, title, description }) => (
              <article key={title} className="feature-card rounded-2xl p-8">
                <div className="mb-6 inline-flex rounded-xl border border-cyan-400/20 bg-cyan-400/10 p-4">
                  <Icon size={28} className="text-cyan-400" />
                </div>
                <h3 className="mb-3 text-xl font-semibold">{title}</h3>
                <p className="leading-relaxed text-gray-400">
                  {description}
                </p>
              </article>
            ))}
          </div>
        </section>

        {/* HOW IT WORKS */}
        <section
          id="workflow"
          className="scroll-mt-24 border-y border-white/5 bg-[#080c13] py-28"
        >
          <div className="mx-auto max-w-7xl px-6">

            <div className="mb-16 text-center">
              <p className="mb-4 text-sm font-semibold uppercase tracking-[0.3em] text-cyan-400">
                Simple Workflow
              </p>
              <h2 className="text-4xl font-bold md:text-5xl">
                Three steps to the cloud.
              </h2>
            </div>

            <div className="grid gap-8 md:grid-cols-3">
              {steps.map(({ number, icon: Icon, title, description }) => (
                <article
                  key={number}
                  className="relative overflow-hidden rounded-2xl border border-white/10 bg-black/30 p-8"
                >
                  <span className="absolute right-5 top-0 text-7xl font-bold text-white/5">
                    {number}
                  </span>

                  <Icon size={40} className="mb-7 text-cyan-400" />

                  <h3 className="mb-4 text-2xl font-semibold">
                    {title}
                  </h3>

                  <p className="leading-relaxed text-gray-400">
                    {description}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* TECHNOLOGY STACK */}
        <section
          id="technology"
          className="mx-auto max-w-7xl scroll-mt-24 px-6 py-28 text-center"
        >
          <p className="mb-4 text-sm font-semibold uppercase tracking-[0.3em] text-cyan-400">
            Our Technology Stack
          </p>

          <h2 className="text-4xl font-bold md:text-5xl">
            Built for modern engineering.
          </h2>

          <p className="mx-auto mt-5 max-w-xl text-gray-400">
            Our implemented prototype combines modern development,
            DevOps and cloud technologies.
          </p>

          <div className="mx-auto mt-12 flex max-w-4xl flex-wrap justify-center gap-4">
            {technologies.map((tech) => (
              <div
                key={tech}
                className="rounded-xl border border-white/10 bg-white/[0.03] px-6 py-4 font-medium text-gray-300 transition hover:border-cyan-400/50 hover:text-cyan-400"
              >
                {tech}
              </div>
            ))}
          </div>
        </section>

        {/* CTA SECTION */}
        <section id="get-started" className="scroll-mt-24 px-6 pb-28">
          <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl border border-cyan-400/20 bg-gradient-to-br from-cyan-950/30 to-[#080b12] p-10 text-center md:p-20">

            <Rocket
              size={50}
              className="mx-auto mb-7 text-cyan-400"
            />

            <h2 className="text-4xl font-bold md:text-5xl">
              Your next deployment starts here.
            </h2>

            <p className="mx-auto mt-6 max-w-xl text-gray-400">
              Connect your code, automate your workflow and bring
              your ideas to the cloud.
            </p>

            <Link
              to="/dashboard"
              className="mx-auto mt-8 inline-flex items-center gap-3 rounded-xl bg-cyan-400 px-8 py-4 font-semibold text-black transition hover:bg-cyan-300"
            >
              <Rocket size={22} />
              {showcase ? "Open Demo Dashboard" : "Open Developer Dashboard"}
              <ArrowRight size={18} />
            </Link>

            <p className="mt-4 text-xs text-gray-500">
              {showcase ? "Public showcase only. Explore sample project history without signing in. Actual builds, authentication and deployments run in the local prototype." : "Local workspace — GitHub authentication and trusted repository builds require the configured backend."}
            </p>

          </div>
        </section>

      </main>

      {/* FOOTER */}
      <footer className="border-t border-white/10 bg-black/40 px-6 py-12">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-6 md:flex-row">

          <a href="#" className="flex items-center gap-3">
            <Rocket className="text-cyan-400" size={25} />
            <span className="text-xl font-bold">
              Deploy<span className="text-cyan-400">X</span>
            </span>
          </a>

          <p className="text-sm text-gray-500">
            Automated Cloud Deployment & CI/CD Platform
          </p>

          <p className="text-sm text-gray-500">
            © {new Date().getFullYear()} DeployX
          </p>

        </div>
      </footer>

    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/dashboard" element={showcase ? <DemoDashboard /> : <Suspense fallback={<div className="min-h-screen bg-[#05070b] p-10 text-white">Loading workspace…</div>}><LocalDashboard /></Suspense>} />
        <Route path="*" element={<LandingPage />} />
      </Routes>
    </BrowserRouter>
  );
}
