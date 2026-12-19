// Always synchronize after page rendering, including early-return DSP pages.
const bottomDestinations=[
    {page:'albums',label:'专辑资料馆',pages:new Set(['albums','album'])},
    {page:'tracks',label:'全部曲目',pages:new Set(['tracks'])},
    {page:'player',label:'车机播放',pages:new Set(['player'])},
];
const bottomNavigation=document.querySelector('.navigation');
bottomNavigation.replaceChildren();
bottomDestinations.forEach(destination=>{
    const button=document.createElement('button');
    button.type='button';button.className='key';button.textContent=destination.label;
    button.onclick=()=>{page=destination.page;render()};bottomNavigation.append(button);
});
function updateBottomNavigation(){
    [...bottomNavigation.children].forEach((button,index)=>{
        const active=bottomDestinations[index].pages.has(page);
        button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));
        if(active)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
    });
}
const renderPage=render;
render=function(){try{return renderPage()}finally{updateBottomNavigation()}};
updateBottomNavigation();
