const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),test=require('node:test');
const source=fs.readFileSync(path.resolve(__dirname,'../../../tools/preview-gui-services.js'),'utf8');

function fixture(storage, extraUsbItems) {
    const dimensions=[];
    const window={
        mzdPreviewServiceDefaults:{},
        mzdPreviewWallpaperUsbItems:extraUsbItems,
        localStorage:{
            getItem(key){return storage[key]||null;},
            setItem(key,value){storage[key]=value;}
        },
        setTimeout(fn){return setTimeout(fn,0);}
    };
    const document={createElement(name){
        assert.equal(name,'canvas');
        const canvas={width:0,height:0,getContext(){
            return {
                createLinearGradient(){return {addColorStop(){}};},
                fillRect(){},beginPath(){},arc(){},fill(){},moveTo(){},lineTo(){},closePath(){}
            };
        },toDataURL(type){
            dimensions.push({width:canvas.width,height:canvas.height,type:type});
            return 'data:image/png;base64,PREVIEW_FIXTURE';
        }};
        return canvas;
    }};
    vm.runInNewContext(source,{window:window,document:document,JSON:JSON,Array:Array,Object:Object,Error:Error,String:String});
    return {services:window.MzdGuiServices,dimensions:dimensions};
}

function request(services,operation,args) {
    return new Promise((resolve,reject)=>{
        services.request('wallpaper-manager',operation,args,(error,result)=>error?reject(new Error(error)):resolve(result));
    });
}

test('emulated Wallpaper Manager service',async t=>{
    const extraUsb=[
        {source:'sda1',name:'Mazda6-racing-widescreen-1.png',label:'Mazda6-racing-widescreen-1.png',bytes:163365,url:'data:image/png;base64,WIKI_FIXTURE_1'},
        {source:'sda1',name:'Mazda6-racing-widescreen-2.png',label:'Mazda6-racing-widescreen-2.png',bytes:156617,url:'data:image/png;base64,WIKI_FIXTURE_2'}
    ];
    const storage={}, env=fixture(storage,extraUsb), gallery=await request(env.services,'gallery',{});
    await t.test('generates 5 loadable 800 x 480 PNG gallery entries',()=>{
        assert.equal(gallery.images.length,5);
        assert.deepEqual(env.dimensions.map(value=>[value.width,value.height,value.type]),[
            [800,480,'image/png'],[800,480,'image/png'],[800,480,'image/png'],[800,480,'image/png'],[800,480,'image/png']
        ]);
        assert(gallery.images.every(image=>image.url.indexOf('data:image/png;base64,')===0));
    });

    await request(env.services,'save',{version:1,selected:gallery.images[0].id,enabled:false,interval:30,slides:[gallery.images[0].id],offscreen:true});
    const usb=await request(env.services,'usb',{});
    await t.test('lists 5 synthetic USB wallpaper files plus wiki wallpaper items',()=>{
        assert.equal(usb.status,'ready');
        assert.equal(usb.items.length,7);
        assert.equal(usb.items[5].name,'Mazda6-racing-widescreen-1.png');
        assert.equal(usb.items[6].name,'Mazda6-racing-widescreen-2.png');
    });
    const prepared=await request(env.services,'prepare',{source:usb.items[5].source,name:usb.items[5].name});
    await t.test('prepares an image URL for the real import client',()=>{
        assert.equal(prepared.url,'data:image/png;base64,WIKI_FIXTURE_1');
    });
    const imported=await request(env.services,'commit',{ticket:prepared.ticket,width:800,height:480});
    await t.test('commits imports into the gallery and preserves offscreen',()=>{
        assert.equal(imported.images.length,6);
        assert.equal(imported.images[5].label,'Mazda6-racing-widescreen-1.png');
        assert.equal(imported.settings.selected,gallery.images[0].id);
        assert.equal(imported.settings.offscreen,true);
    });

    await request(env.services,'delete',{id:imported.images[5].id});
    const reloaded=fixture(storage,extraUsb), persisted=await request(reloaded.services,'gallery',{});
    await t.test('deletes imports and preserves browser settings after reload',()=>{
        assert.equal(persisted.images.length,5);
        assert.equal(persisted.settings.interval,30);
        assert.equal(persisted.settings.selected,gallery.images[0].id);
        assert.equal(persisted.settings.offscreen,true);
        assert(!persisted.images.some(image=>image.id===imported.images[5].id));
    });
});
