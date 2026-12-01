import type { ReactNode } from 'react';
import './DashboardPageHero.css';

interface DashboardPageHeroProps {
  title: ReactNode;
  subtitle: string;
  className?: string;
}

export function DashboardPageHero({ title, subtitle, className }: DashboardPageHeroProps) {
  return (
    <header className={`dashboard-page-hero ${className ?? ''}`.trim()}>
      <h1 className="dashboard-page-hero-title">{title}</h1>
      <p className="dashboard-page-hero-subtitle">{subtitle}</p>
    </header>
  );
}