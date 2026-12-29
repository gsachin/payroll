package com.payroll.mobile.database

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase

@Database(
    entities = [
        CachedRosterEntity::class,
        CachedRosterRowEntity::class,
        AttendanceBatchEntity::class,
        AttendanceBatchRowEntity::class,
    ],
    version = 1,
    exportSchema = false,
)
abstract class PayrollDatabase : RoomDatabase() {
    abstract fun attendanceDao(): AttendanceDao

    companion object {
        fun create(context: Context): PayrollDatabase =
            Room.databaseBuilder(
                context.applicationContext,
                PayrollDatabase::class.java,
                "payroll_offline.db",
            ).build()
    }
}
