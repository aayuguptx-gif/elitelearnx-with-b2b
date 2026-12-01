import React from 'react';
import {
  Calculator,
  Landmark,
  Atom,
  FlaskConical,
  Leaf,
  BookOpen,
  TrendingUp,
  Code2,
  BarChart3,
  Globe,
  Briefcase,
  Brain,
  Scale,
  FileText
} from 'lucide-react';

export interface SubjectMatch {
  subject: string;
  icon: React.ComponentType<{ className?: string }>;
  accentColor: string;
}

const SUBJECT_RULES: Array<{
  keywords: string[];
  subject: string;
  icon: React.ComponentType<{ className?: string }>;
  accentColor: string;
}> = [
  {
    keywords: ['math', 'algebra', 'calculus', 'geometry', 'trigonometry', 'statistics', 'arithmetic', 'matrix', 'integral', 'derivative'],
    subject: 'Mathematics',
    icon: Calculator,
    accentColor: 'text-amber-400 group-hover:text-amber-300'
  },
  {
    keywords: ['history', 'civics', 'political', 'politics', 'government', 'dynasty', 'empire', 'revolution', 'war'],
    subject: 'History',
    icon: Landmark,
    accentColor: 'text-orange-400 group-hover:text-orange-300'
  },
  {
    keywords: ['physics', 'quantum', 'mechanics', 'thermodynamics', 'gravity', 'optics', 'relativity', 'energy'],
    subject: 'Physics & Science',
    icon: Atom,
    accentColor: 'text-cyan-400 group-hover:text-cyan-300'
  },
  {
    keywords: ['chemistry', 'chemical', 'organic', 'inorganic', 'molecule', 'periodic', 'reaction', 'acid', 'base', 'solution'],
    subject: 'Chemistry',
    icon: FlaskConical,
    accentColor: 'text-emerald-400 group-hover:text-emerald-300'
  },
  {
    keywords: ['biology', 'botany', 'zoology', 'cell', 'dna', 'genetics', 'ecology', 'photosynthesis', 'organism', 'evolution'],
    subject: 'Biology',
    icon: Leaf,
    accentColor: 'text-lime-400 group-hover:text-lime-300'
  },
  {
    keywords: ['literature', 'english', 'poetry', 'novel', 'shakespeare', 'prose', 'author', 'grammar', 'essay', 'writing'],
    subject: 'Literature',
    icon: BookOpen,
    accentColor: 'text-[#C3B1FF] group-hover:text-white'
  },
  {
    keywords: ['economics', 'finance', 'accounting', 'banking', 'market', 'inflation', 'gdp', 'fiscal', 'monetary', 'investment', 'wealth'],
    subject: 'Economics & Finance',
    icon: TrendingUp,
    accentColor: 'text-teal-400 group-hover:text-teal-300'
  },
  {
    keywords: ['computer', 'programming', 'coding', 'python', 'java', 'javascript', 'algorithm', 'software', 'react', 'html', 'sql', 'api', 'database'],
    subject: 'Computer Science',
    icon: Code2,
    accentColor: 'text-indigo-400 group-hover:text-indigo-300'
  },
  {
    keywords: ['analytics', 'data', 'chart', 'metrics', 'dashboard', 'statistics', 'analysis'],
    subject: 'Data Analytics',
    icon: BarChart3,
    accentColor: 'text-sky-400 group-hover:text-sky-300'
  },
  {
    keywords: ['geography', 'environment', 'earth', 'climate', 'map', 'continent', 'ocean', 'ecosystem'],
    subject: 'Geography & Environment',
    icon: Globe,
    accentColor: 'text-blue-400 group-hover:text-blue-300'
  },
  {
    keywords: ['business', 'management', 'marketing', 'startup', 'strategy', 'entrepreneurship', 'leadership', 'corporate', 'brand'],
    subject: 'Business & Management',
    icon: Briefcase,
    accentColor: 'text-amber-300 group-hover:text-amber-200'
  },
  {
    keywords: ['psychology', 'mind', 'cognition', 'behavior', 'therapy', 'neuroscience', 'psyche', 'emotion'],
    subject: 'Psychology',
    icon: Brain,
    accentColor: 'text-rose-400 group-hover:text-rose-300'
  },
  {
    keywords: ['law', 'legal', 'constitution', 'justice', 'court', 'contract', 'rights', 'legislation'],
    subject: 'Law',
    icon: Scale,
    accentColor: 'text-yellow-400 group-hover:text-yellow-300'
  }
];

export function getSubjectMatch(title: string = ''): { icon: React.ComponentType<{ className?: string }>; subject: string; accentColor: string } {
  const lowerTitle = title.toLowerCase();

  for (const rule of SUBJECT_RULES) {
    for (const kw of rule.keywords) {
      const regex = new RegExp(`\\b${kw}\\b`, 'i');
      if (regex.test(lowerTitle) || lowerTitle.includes(kw)) {
        return {
          icon: rule.icon,
          subject: rule.subject,
          accentColor: rule.accentColor
        };
      }
    }
  }

  return {
    icon: FileText,
    subject: 'General Notes',
    accentColor: 'text-[#B7AE9E] group-hover:text-[#F4F0E8]'
  };
}
