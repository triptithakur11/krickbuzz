import { useRef } from "react";

export default function Tabs({ tabs, active, onChange }) {
    const refs = useRef({});

    function onKeyDown(event) {
        const i = tabs.findIndex(t => t.id === active);
        const target = {
            ArrowRight: (i + 1) % tabs.length,
            ArrowLeft: (i - 1 + tabs.length) % tabs.length,
            Home: 0, End: tabs.length - 1
        }[event.key];
        if (target === undefined) return;

        event.preventDefault();
        onChange(tabs[target].id);
        refs.current[tabs[target].id].focus();
    }

    return (
        <div className="tabs" role="tablist" aria-label="Match" onKeyDown={onKeyDown}>
            {tabs.map(({ id, label }) => (
                <button key={id} type="button" role="tab" id={`tab-${id}`}
                    ref={el => { refs.current[id] = el; }}
                    aria-selected={id === active} aria-controls={`panel-${id}`}
                    tabIndex={id === active ? 0 : -1}
                    onClick={() => onChange(id)}>
                    {label}
                </button>
            ))}
        </div>
    );
}

export function Panel({ id, active, children }) {
    return (
        <div role="tabpanel" id={`panel-${id}`} aria-labelledby={`tab-${id}`}
            hidden={id !== active}>
            {children}
        </div>
    );
}
