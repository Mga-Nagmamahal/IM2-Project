import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../App.jsx';

describe('PR #01 Project Scaffold', () => {
  it('renders the HOPE, Inc. CMS scaffold inside React Router', () => {
    render(
      <MemoryRouter>
        <App />
      </MemoryRouter>
    );
    expect(screen.getByRole('heading', { name: /HOPE, Inc\. CMS/i })).toBeInTheDocument();
  });
});
