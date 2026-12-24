import type { Metadata } from 'next';
export const metadata:Metadata={title:'ClearZone Sentinel',description:'Survey-based road-risk awareness with location alerts. Know the road ahead.'};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>}
