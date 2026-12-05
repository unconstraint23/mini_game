import React from "react";

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallback?: React.ReactNode;
  label?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message = error instanceof Error ? error.message : "未知渲染异常";
    return { hasError: true, message };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.warn("[NeuroPulse ErrorBoundary]", this.props.label || "root", error, info);
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, message: "" });
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      if (this.props.fallback !== undefined) {
        return this.props.fallback;
      }
      return (
        <div className="w-full h-full min-h-[220px] flex flex-col items-center justify-center p-6 text-center bg-slate-950/90 rounded-3xl border border-cyan-500/20">
          <div className="text-sm font-bold text-white mb-1">
            {this.props.label ? `${this.props.label}已切换至安全模式` : "界面组件遇到临时异常"}
          </div>
          <p className="text-xs text-slate-400 max-w-sm mb-4">
            你的所有本地训练记录均安全无损（{this.state.message}）。
          </p>
          <button
            type="button"
            onClick={this.handleReset}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 hover:bg-cyan-500/30 transition"
          >
            重新加载视图
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
